import {
  buildPaper,
  MANUSCRIPT_ID,
  openRecordsDatabase,
  PNG_DATA_URL,
  writePaper,
} from './historyTestEnvironment';

import Dexie from 'dexie';

import { readPaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  restoreSavePoint,
  type RestoreScope,
} from '@/local-db/research/history/researchHistoryRestore';
import {
  createSavePoint,
  loadSavePointRecords,
} from '@/local-db/research/history/researchHistorySavePoints';
import {
  createResearchHistoryStore,
  type PersistentResearchHistoryStore,
} from '@/local-db/research/history/researchHistoryStore';
import { type SavePoint } from '@/local-db/research/history/researchHistoryTypes';

const STORE_NAME = 'history-test-restore';

describe('restoreSavePoint', () => {
  let store: PersistentResearchHistoryStore;
  let records: Dexie;
  let first: SavePoint;

  const save = async () =>
    (
      await createSavePoint({
        store,
        manuscriptId: MANUSCRIPT_ID,
        paperRecords: await readPaperRecords(records, MANUSCRIPT_ID),
        kind: 'MANUAL',
        message: 'Saved',
      })
    ).savePoint;

  const restore = (scope: RestoreScope = { kind: 'PAPER' }) =>
    restoreSavePoint({
      database: records,
      store,
      savePoint: first,
      scope,
      beforeMessage: 'Before restoring',
      afterMessage: 'Restored',
    });

  beforeEach(async () => {
    await Dexie.delete(STORE_NAME);
    await Dexie.delete('history-test-records');
    store = createResearchHistoryStore(STORE_NAME);
    records = openRecordsDatabase();
    await writePaper(records, buildPaper());
    first = await save();

    // The paper moves on: an edit, a deletion, an addition, a new image.
    await records
      .table('manuscriptSection')
      .update('section-1', { content: 'Rewritten.', updatedAt: '2026-03-01' });
    await records
      .table('manuscriptSection')
      .update('section-2', { deletedAt: '2026-03-01' });
    await records.table('manuscriptSection').put({
      id: 'section-3',
      manuscriptId: MANUSCRIPT_ID,
      name: 'Added later',
      deletedAt: null,
    });
    await records.table('figure').update('figure-1', {
      imageUrl: '',
      position: 7,
      altText: 'Set later',
    });
    await records.table('reference').delete('reference-1');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    store.close();
    records.close();
  });

  it('puts the whole paper back under the same ids', async () => {
    const result = await restore();
    expect(result.status).toBe('RESTORED');

    const paper = await readPaperRecords(records, MANUSCRIPT_ID);
    expect(paper.manuscriptSection.map(({ id }) => id)).toEqual([
      'section-1',
      'section-2',
    ]);
    expect(paper.manuscriptSection[0].content).toBe('Dust travels far.');
    expect(paper.figure[0].imageUrl).toBe(PNG_DATA_URL);
    expect(paper.figure[0]).not.toHaveProperty('altText');
    expect(paper.figure[0].position).toBe(7);
    expect(paper.reference[0].citationKey).toBe('li2017');
    // Removed as the app removes: still there, marked deleted.
    expect(
      (await records.table('manuscriptSection').get('section-3')).deletedAt,
    ).toEqual(expect.any(String));
  });

  it('saves before and after, and loses nothing', async () => {
    const result = await restore();
    if (result.status !== 'RESTORED') throw new Error('not restored');
    const points = await store.listSavePoints(MANUSCRIPT_ID);
    expect(points.map(({ kind }) => kind)).toEqual([
      'AFTER_RESTORE',
      'BEFORE_RESTORE',
      'MANUAL',
    ]);
    const before = await loadSavePointRecords(store, result.before);
    expect(before.manuscriptSection.map(({ content }) => content)).toEqual([
      'Rewritten.',
      undefined,
    ]);
    expect(result.after?.records).toEqual(first.records);
  });

  it('uses the newest save point as the one before when it is up to date', async () => {
    const latest = await save();
    const result = await restore();
    expect(result).toMatchObject({ before: { id: latest.id } });
    expect(await store.listSavePoints(MANUSCRIPT_ID)).toHaveLength(3);
  });

  it('restores one section and leaves the rest alone', async () => {
    await restore({
      kind: 'RECORD',
      objectName: 'manuscriptSection',
      recordId: 'section-2',
    });
    const paper = await readPaperRecords(records, MANUSCRIPT_ID);
    expect(paper.manuscriptSection.map(({ id }) => id)).toEqual([
      'section-1',
      'section-2',
      'section-3',
    ]);
    expect(paper.manuscriptSection[0].content).toBe('Rewritten.');
    expect(paper.figure[0].imageUrl).toBe('');
    expect(paper.reference).toEqual([]);
  });

  it('restores one figure with its image', async () => {
    await restore({
      kind: 'RECORD',
      objectName: 'figure',
      recordId: 'figure-1',
    });
    const paper = await readPaperRecords(records, MANUSCRIPT_ID);
    expect(paper.figure[0].imageUrl).toBe(PNG_DATA_URL);
    expect(paper.manuscriptSection[0].content).toBe('Rewritten.');
  });

  it('does nothing when the part is already the same', async () => {
    await restore();
    const count = (await store.listSavePoints(MANUSCRIPT_ID)).length;
    expect(await restore()).toMatchObject({ status: 'UNCHANGED' });
    expect(await store.listSavePoints(MANUSCRIPT_ID)).toHaveLength(count);
  });

  it('changes nothing when a write fails halfway', async () => {
    const readAll = () => readPaperRecords(records, MANUSCRIPT_ID);
    const before = await readAll();
    records.table('reference').hook('creating', () => {
      throw new Error('disk trouble');
    });
    await expect(restore()).rejects.toThrow('disk trouble');
    expect(await readAll()).toEqual(before);
    expect((await store.listSavePoints(MANUSCRIPT_ID))[0].kind).toBe(
      'BEFORE_RESTORE',
    );
  });

  it('changes nothing when the save point before it cannot be stored', async () => {
    const before = await readPaperRecords(records, MANUSCRIPT_ID);
    jest
      .spyOn(store, 'commitSavePoint')
      .mockRejectedValueOnce(
        Object.assign(new Error('full'), { name: 'QuotaExceededError' }),
      );
    await expect(restore()).rejects.toThrow('full');
    expect(await readPaperRecords(records, MANUSCRIPT_ID)).toEqual(before);
  });

  it('stops when the paper is edited in the meantime', async () => {
    const commit = store.commitSavePoint;
    jest
      .spyOn(store, 'commitSavePoint')
      .mockImplementationOnce(async (savePoint, objects) => {
        await commit(savePoint, objects);
        await records
          .table('manuscriptSection')
          .update('section-1', { content: 'Typed in another tab.' });
      });
    await expect(restore()).rejects.toMatchObject({ code: 'PAPER_CHANGED' });
    const paper = await readPaperRecords(records, MANUSCRIPT_ID);
    expect(paper.manuscriptSection[0].content).toBe('Typed in another tab.');
  });

  it('reports a restore whose new state could not be saved', async () => {
    await save();
    jest
      .spyOn(store, 'commitSavePoint')
      .mockRejectedValueOnce(new Error('full'));
    const result = await restore();
    expect(result).toMatchObject({
      status: 'RESTORED',
      afterError: expect.any(Error),
    });
  });

  it('refuses a damaged save point before touching the paper', async () => {
    const before = await readPaperRecords(records, MANUSCRIPT_ID);
    first = { ...first, message: 'Forged' };
    await expect(restore()).rejects.toMatchObject({ code: 'DAMAGED' });
    expect(await readPaperRecords(records, MANUSCRIPT_ID)).toEqual(before);
    expect(await store.listSavePoints(MANUSCRIPT_ID)).toHaveLength(1);
  });

  it('never overwrites the shared journal template, but brings back a lost one', async () => {
    await records
      .table('journalTemplate')
      .update('journal-1', { citationStyleId: 'apa' });
    expect(await restore()).toMatchObject({ journalTemplateDiffers: true });
    expect(
      (await records.table('journalTemplate').get('journal-1')).citationStyleId,
    ).toBe('apa');

    await records.table('journalTemplate').delete('journal-1');
    await records.table('manuscript').update(MANUSCRIPT_ID, { name: 'Again' });
    expect(await restore()).toMatchObject({ journalTemplateDiffers: false });
    expect(
      (await records.table('journalTemplate').get('journal-1')).citationStyleId,
    ).toBe('copernicus');
  });

  describe('the data behind the paper', () => {
    const readDataset = () => records.table('dataset').get('dataset-1');

    beforeEach(async () => {
      await records.table('dataset').put({
        id: 'dataset-1',
        name: 'Made-up filters',
        dataTable: 'a,b\n1,2',
        deletedAt: null,
      });
      await records.table('manuscript').update(MANUSCRIPT_ID, {
        namedValues: JSON.stringify([
          {
            name: 'total',
            source: {
              kind: 'DATASET',
              datasetId: 'dataset-1',
              statistic: 'SUM',
              column: 'b',
            },
            format: { rounding: 'PLAIN' },
            result: 2,
          },
        ]),
      });
      first = await save();
      expect(Object.keys(first.records.dataset)).toEqual(['dataset-1']);
    });

    it('comes back when the workspace lost it', async () => {
      await records.table('dataset').delete('dataset-1');
      expect(await restore()).toMatchObject({ differingDatasets: [] });
      expect((await readDataset()).dataTable).toBe('a,b\n1,2');
    });

    it('is left alone when it holds something else now, and can be restored by itself', async () => {
      await records.table('dataset').update('dataset-1', {
        dataTable: 'a,b\n1,9',
      });
      expect(await restore()).toMatchObject({
        differingDatasets: ['Made-up filters'],
      });
      expect((await readDataset()).dataTable).toBe('a,b\n1,9');

      await restore({
        kind: 'RECORD',
        objectName: 'dataset',
        recordId: 'dataset-1',
      });
      expect((await readDataset()).dataTable).toBe('a,b\n1,2');
    });
  });
});
