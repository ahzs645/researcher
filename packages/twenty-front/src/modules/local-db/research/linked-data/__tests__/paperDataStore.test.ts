import { type NamedValue } from '@/local-db/research/linked-data/namedValueTypes';
import { parseNamedValues } from '@/local-db/research/linked-data/namedValueStore';
import {
  listPapersUsingDataset,
  storeNamedValue,
  updatePaperField,
} from '@/local-db/research/linked-data/paperDataStore';
import { openRecordsDatabase } from '@/local-db/research/history/__tests__/historyTestEnvironment';

const typed = (name: string, text: string): NamedValue => ({
  name,
  source: { kind: 'TYPED', text },
  format: { rounding: 'PLAIN' },
  note: 'Made up',
});

describe('paperDataStore', () => {
  const database = openRecordsDatabase('paper-data-store');

  beforeEach(async () => {
    await Promise.all(database.tables.map((table) => table.clear()));
    await database.table('manuscript').put({
      id: 'm',
      name: 'The slope is {{slope}}',
      coverLetter: 'It is {{slope}}.',
      submissionExtras: '{"amt":{"SHORT_SUMMARY":"We got {{slope}}."}}',
      namedValues: JSON.stringify([
        typed('slope', '2'),
        {
          name: 'double',
          source: { kind: 'FORMULA', expression: 'slope * 2' },
        },
      ]),
    });
    await database.table('manuscriptSection').bulkPut([
      { id: 's1', manuscriptId: 'm', content: 'It is {{slope}}, {{slopes}}.' },
      { id: 's2', manuscriptId: 'other', content: 'It is {{slope}}.' },
    ]);
    await database
      .table('figure')
      .put({ id: 'f1', manuscriptId: 'm', caption: 'With {{ slope }}.' });
    await database.table('reviewerComment').put({
      id: 'c1',
      manuscriptId: 'm',
      commentText: 'Is {{slope}} right?',
      replyText: 'It is {{slope}}.',
    });
  });
  afterAll(() => database.delete());

  const names = async () =>
    parseNamedValues(
      (await database.table('manuscript').get('m')).namedValues,
    ).map(({ name }) => name);

  it('renames a number together with the texts and formulas that use it', async () => {
    const changed = await storeNamedValue(
      database,
      'm',
      typed('slope_all', '2'),
      'slope',
    );
    expect(await names()).toEqual(['slope_all', 'double']);
    const manuscript = await database.table('manuscript').get('m');
    expect(manuscript.name).toBe('The slope is {{slope_all}}');
    expect(parseNamedValues(manuscript.namedValues)[1].source).toEqual({
      kind: 'FORMULA',
      expression: 'slope_all * 2',
    });
    const content = async (id: string) =>
      (await database.table('manuscriptSection').get(id)).content;
    expect(await content('s1')).toBe('It is {{slope_all}}, {{slopes}}.');
    expect(await content('s2')).toBe('It is {{slope}}.');
    expect((await database.table('figure').get('f1')).caption).toBe(
      'With {{slope_all}}.',
    );
    expect(manuscript).toMatchObject({
      coverLetter: 'It is {{slope_all}}.',
      submissionExtras: '{"amt":{"SHORT_SUMMARY":"We got {{slope_all}}."}}',
    });
    expect(await database.table('reviewerComment').get('c1')).toMatchObject({
      commentText: 'Is {{slope}} right?',
      replyText: 'It is {{slope_all}}.',
    });
    expect(changed.map(({ id }) => id).sort()).toEqual(['c1', 'f1', 'm', 's1']);
  });

  it('does not let a rename swallow another number', async () => {
    await expect(
      storeNamedValue(database, 'm', typed('double', '2'), 'slope'),
    ).rejects.toThrow();
    expect(await names()).toEqual(['slope', 'double']);
  });

  it('keeps what two tabs add at the same time', async () => {
    await Promise.all([
      storeNamedValue(database, 'm', typed('first', '1'), undefined),
      storeNamedValue(database, 'm', typed('second', '2'), undefined),
      updatePaperField(database, 'm', 'optionalGroups', () => '[]'),
    ]);
    expect((await names()).sort()).toEqual([
      'double',
      'first',
      'second',
      'slope',
    ]);
    expect((await database.table('manuscript').get('m')).optionalGroups).toBe(
      '[]',
    );
  });

  it('finds every paper a dataset is used in', async () => {
    await database.table('figure').put({
      id: 'f2',
      manuscriptId: 'm',
      dataLinks: JSON.stringify([
        { panel: 0, series: 0, datasetId: 'd', x: 'a', y: 'b' },
      ]),
      datasetId: 'd',
    });
    expect(
      (await listPapersUsingDataset(database, 'd')).map(({ id }) => id),
    ).toEqual(['m']);
    expect(await listPapersUsingDataset(database, 'nobody')).toEqual([]);
  });
});
