import {
  buildPaper,
  MANUSCRIPT_ID,
  openRecordsDatabase,
  writePaper,
} from './historyTestEnvironment';

import Dexie from 'dexie';

import { subscribeToWorkspaceChanges } from '@/local-db/data-source/workspaceChanges';
import {
  getWorkspaceHistoryStore,
  recordSavePoint,
  restoreFromSavePoint,
} from '@/local-db/research/history/researchHistoryWorkspace';

const DATABASE_NAME = 'history-test-workspace';
const mockDataSource: { db?: Dexie } = {};
jest.mock('@/local-db/data-source/buildBridgeDataSource', () => ({
  getBridgeDataSource: () => mockDataSource,
}));

const MESSAGES = { beforeMessage: 'Before', afterMessage: 'After' };

describe('restoreFromSavePoint', () => {
  let records: Dexie;

  beforeEach(async () => {
    await Dexie.delete(DATABASE_NAME);
    records = openRecordsDatabase(DATABASE_NAME);
    mockDataSource.db = records;
    await writePaper(records, buildPaper());
  });

  afterEach(() => {
    getWorkspaceHistoryStore().close();
    records.close();
  });

  it('tells open editors which records it wrote or removed, once stored', async () => {
    const { savePoint } = await recordSavePoint({
      manuscriptId: MANUSCRIPT_ID,
      kind: 'MANUAL',
      message: 'Draft',
    });
    const sections = records.table('manuscriptSection');
    await sections.update('section-1', { content: 'Rewritten.' });
    await sections.put({
      id: 'section-9',
      manuscriptId: MANUSCRIPT_ID,
      name: 'Added later',
      deletedAt: null,
    });

    const heard: Array<{ recordIds: string[]; stored: Promise<unknown> }> = [];
    const unsubscribe = subscribeToWorkspaceChanges(
      DATABASE_NAME,
      ({ recordIds }) =>
        heard.push({ recordIds, stored: sections.get('section-1') }),
    );
    await restoreFromSavePoint(savePoint, { kind: 'PAPER' }, MESSAGES);
    expect(heard.map(({ recordIds }) => recordIds)).toEqual([
      ['section-1', 'section-9'],
    ]);
    expect(await heard[0].stored).not.toMatchObject({ content: 'Rewritten.' });

    await restoreFromSavePoint(savePoint, { kind: 'PAPER' }, MESSAGES);
    expect(heard).toHaveLength(1);
    unsubscribe();
  });
});
