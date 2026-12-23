import 'fake-indexeddb/auto';

import Dexie from 'dexie';
import { type DataSourceFindManyArgs } from 'twenty-shared/data-source';

import { getBridgeDataSourceBundle } from '@/local-db/data-source/buildBridgeDataSource';
import {
  createDexieDataSource,
  type DexieDataSource,
} from '@/local-db/data-source/createDexieDataSource';
import {
  type SaveConflict,
  setSaveConflictResolver,
} from '@/local-db/data-source/saveConflicts';
import {
  STALE_SAVE_MESSAGE,
  STORAGE_FULL_MESSAGE,
} from '@/local-db/data-source/saveErrors';

const DATABASE_NAME = 'overlapping-saves';
const ALL: DataSourceFindManyArgs = {};

// Two data sources over one database stand for two tabs of the browser.
const openTab = (): DexieDataSource =>
  createDexieDataSource({
    bundle: getBridgeDataSourceBundle(),
    databaseName: DATABASE_NAME,
  });

describe('overlapping saves', () => {
  let here: DexieDataSource;
  let elsewhere: DexieDataSource;

  const stored = async () =>
    here.db.table('manuscriptSection').get('text') as Promise<
      Record<string, unknown>
    >;

  beforeEach(async () => {
    setSaveConflictResolver(null);
    await Dexie.delete(DATABASE_NAME);
    here = openTab();
    elsewhere = openTab();
    await here.createOne(
      'manuscriptSection',
      { id: 'text', name: 'Methods', content: 'Start.', wordCount: 1 },
      {},
    );
    await here.findMany('manuscriptSection', ALL, {});
    await elsewhere.findMany('manuscriptSection', ALL, {});
  });

  afterEach(() => {
    here.db.close();
    elsewhere.db.close();
  });

  it('keeps both of two overlapping saves to different fields', async () => {
    await Promise.all([
      here.updateOne('manuscriptSection', 'text', { content: 'Typed.' }, {}),
      here.updateOne('manuscriptSection', 'text', { name: 'Methods 2' }, {}),
      elsewhere.updateOne('manuscriptSection', 'text', { wordLimit: 90 }, {}),
    ]);

    expect(await stored()).toMatchObject({
      content: 'Typed.',
      name: 'Methods 2',
      wordLimit: 90,
    });
  });

  it('refuses a stale save when there is no way to ask', async () => {
    await elsewhere.updateOne(
      'manuscriptSection',
      'text',
      { content: 'Theirs.' },
      {},
    );
    await expect(
      here.updateOne('manuscriptSection', 'text', { content: 'Mine.' }, {}),
    ).rejects.toThrow(STALE_SAVE_MESSAGE);
    expect((await stored()).content).toBe('Theirs.');
  });

  it.each([
    ['MINE', 'Mine.', 2],
    ['THEIRS', 'Theirs.', 5],
  ] as const)(
    'shows both versions and keeps the chosen one: %s',
    async (choice, content, wordCount) => {
      const asked: SaveConflict[] = [];
      setSaveConflictResolver(async (conflict) => {
        asked.push(conflict);
        return choice;
      });
      await elsewhere.updateOne(
        'manuscriptSection',
        'text',
        { content: 'Theirs.', wordCount: 5 },
        {},
      );
      const saved = await here.updateOne(
        'manuscriptSection',
        'text',
        { content: 'Mine.', wordCount: 2, name: 'Renamed' },
        {},
      );

      expect(asked).toHaveLength(1);
      expect(asked[0].fields).toEqual([
        { name: 'content', mine: 'Mine.', theirs: 'Theirs.' },
      ]);
      expect(saved).toMatchObject({ content, wordCount, name: 'Renamed' });
      expect(await stored()).toMatchObject({
        content,
        wordCount,
        name: 'Renamed',
      });
    },
  );

  it('asks again when the other tab saves while the question is open', async () => {
    const asked: unknown[] = [];
    setSaveConflictResolver(async (conflict) => {
      asked.push(conflict.fields[0].theirs);
      if (asked.length === 1) {
        await elsewhere.updateOne(
          'manuscriptSection',
          'text',
          { content: 'Theirs again.' },
          {},
        );
      }
      return 'MINE';
    });
    await elsewhere.updateOne(
      'manuscriptSection',
      'text',
      { content: 'Theirs.' },
      {},
    );
    await here.updateOne('manuscriptSection', 'text', { content: 'Mine.' }, {});

    expect(asked).toEqual(['Theirs.', 'Theirs again.']);
    expect((await stored()).content).toBe('Mine.');
  });

  it('does not ask about its own saves, and leaves untouched fields alone', async () => {
    await here.updateOne('manuscriptSection', 'text', { content: 'One.' }, {});
    await here.updateOne('manuscriptSection', 'text', { content: 'Two.' }, {});
    await elsewhere.updateOne(
      'manuscriptSection',
      'text',
      { name: 'Renamed there' },
      {},
    );
    // A form that sends every field sends the old name along.
    await here.updateOne(
      'manuscriptSection',
      'text',
      { content: 'Three.', name: 'Methods' },
      {},
    );

    expect(await stored()).toMatchObject({
      content: 'Three.',
      name: 'Renamed there',
    });
  });

  it('compares a held form with what it started from, not with a later read', async () => {
    const base = here.holdBase('manuscriptSection', 'text', {
      content: 'Start.',
    });
    await elsewhere.updateOne(
      'manuscriptSection',
      'text',
      { content: 'Theirs.' },
      {},
    );
    await here.findMany('manuscriptSection', ALL, {});
    await expect(
      here.updateOne('manuscriptSection', 'text', { content: 'Mine.' }, {}),
    ).rejects.toThrow(STALE_SAVE_MESSAGE);

    base.rebase({ content: 'Theirs.' });
    await here.updateOne('manuscriptSection', 'text', { content: 'Mine.' }, {});
    await here.updateOne('manuscriptSection', 'text', { content: 'More.' }, {});
    expect((await stored()).content).toBe('More.');
    base.release();
  });

  it('asks before writing to something another tab deleted', async () => {
    const asked: string[] = [];
    setSaveConflictResolver(async ({ kind }) => {
      asked.push(kind);
      return 'MINE';
    });
    await elsewhere.deleteOne('manuscriptSection', 'text', {});
    await here.updateOne('manuscriptSection', 'text', { content: 'Mine.' }, {});

    expect(asked).toEqual(['DELETED']);
    expect(await stored()).toMatchObject({ content: 'Mine.', deletedAt: null });
  });

  it('says in plain words that the storage is full, and keeps the old text', async () => {
    const put = jest
      .spyOn(here.db.table('manuscriptSection'), 'put')
      .mockImplementation(() => {
        throw new DOMException('Quota', 'QuotaExceededError');
      });
    await expect(
      here.updateOne('manuscriptSection', 'text', { content: 'Mine.' }, {}),
    ).rejects.toThrow(STORAGE_FULL_MESSAGE);
    put.mockRestore();
    expect((await stored()).content).toBe('Start.');
  });

  it.each([
    ['manuscript', 'namedValues'],
    ['manuscript', 'optionalGroups'],
    ['manuscript', 'contributorDetails'],
    ['manuscript', 'researchAssets'],
    ['manuscript', 'submissionExtras'],
    ['manuscriptSection', 'optionalGroup'],
    ['figure', 'dataLinks'],
    ['reviewerComment', 'replyText'],
    ['submissionRound', 'files'],
  ])(
    'asks about %s.%s too, and never writes over it',
    async (object, field) => {
      const asked: SaveConflict[] = [];
      setSaveConflictResolver(async (conflict) => {
        asked.push(conflict);
        return 'THEIRS';
      });
      await here.createOne(object, { id: 'part', [field]: 'first' }, {});
      await here.findMany(object, ALL, {});
      await elsewhere.findMany(object, ALL, {});
      await elsewhere.updateOne(object, 'part', { [field]: 'theirs' }, {});
      await here.updateOne(object, 'part', { [field]: 'mine' }, {});

      expect(asked.map(({ fields }) => fields)).toEqual([
        [{ name: field, mine: 'mine', theirs: 'theirs' }],
      ]);
      expect((await here.db.table(object).get('part'))[field]).toBe('theirs');
    },
  );
});
