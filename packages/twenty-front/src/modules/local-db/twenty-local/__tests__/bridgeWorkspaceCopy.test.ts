import 'fake-indexeddb/auto';

import Dexie from 'dexie';
import { strFromU8, unzipSync } from 'fflate';

import { getBridgeDatabaseNames } from '@/local-db/data-source/bridgeDatabaseNames';
import {
  closeBridgeDataSourceForReset,
  ensureBridgeDataSourceSeeded,
  getBridgeDataSource,
} from '@/local-db/data-source/buildBridgeDataSource';
import { readPortableResearchPaperZip } from '@/local-db/research/manuscript/manuscriptPortableZip';
import { buildBridgeWorkspaceCopy } from '@/local-db/twenty-local/buildBridgeWorkspaceCopy';
import {
  countStoredPapers,
  summarizeBridgeDatabase,
} from '@/local-db/twenty-local/readBridgeDatabase';

const { records } = getBridgeDatabaseNames('blank');

describe('a workspace that is about to be erased', () => {
  beforeEach(async () => {
    closeBridgeDataSourceForReset();
    await Dexie.delete(records);
    window.sessionStorage.clear();
    window.history.pushState({}, '', '/');
  });

  it('is not created by asking about it', async () => {
    expect(await countStoredPapers(records)).toBe(0);
    expect(await summarizeBridgeDatabase(records, 'none')).toBeNull();
    expect(await Dexie.exists(records)).toBe(false);
  });

  it('is counted and copied in full', async () => {
    await ensureBridgeDataSourceSeeded();
    const dataSource = getBridgeDataSource();
    for (const id of ['one', 'two']) {
      await dataSource.createOne('manuscript', { id, name: 'Same title' }, {});
      await dataSource.createOne(
        'manuscriptSection',
        {
          name: 'Introduction',
          content: `Text of ${id}`,
          manuscriptId: id,
          sectionType: 'INTRODUCTION',
        },
        {},
      );
    }
    await dataSource.createOne('manuscript', { id: 'gone', name: 'Old' }, {});
    await dataSource.deleteOne('manuscript', 'gone', {});

    expect(await summarizeBridgeDatabase(records, 'none')).toEqual({
      paperNames: ['Same title', 'Same title'],
      sectionCount: 2,
      figureCount: 0,
      referenceCount: 0,
      savePointCount: 0,
    });

    const files = unzipSync(await buildBridgeWorkspaceCopy(records));
    expect(Object.keys(files).sort()).toEqual([
      'README.txt',
      'all-records.json',
      'papers/same-title-2.zip',
      'papers/same-title.zip',
    ]);
    expect(
      ['papers/same-title.zip', 'papers/same-title-2.zip'].map(
        (path) => readPortableResearchPaperZip(files[path]).sections[0].content,
      ),
    ).toEqual(['Text of one', 'Text of two']);
    expect(
      JSON.parse(strFromU8(files['all-records.json'])).manuscript,
    ).toHaveLength(3);
  });
});
