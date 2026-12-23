import './historyTestEnvironment';

import { Dexie } from 'dexie';

import { readLinkedNames } from '@/local-db/research/history/researchHistoryLinkedNames';
import { type PaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import { RESEARCH_RELATIONS } from '@/local-db/research/researchRelations';

it('names the people and projects a paper points at, and skips lost ones', async () => {
  const linked = RESEARCH_RELATIONS.filter(
    ({ many }) => many === 'manuscript',
  ).filter(({ one }) => one !== 'journalTemplate');
  const [relation] = linked;
  const database = new Dexie('linked-names-test');
  database
    .version(1)
    .stores(
      Object.fromEntries(RESEARCH_RELATIONS.map(({ one }) => [one, 'id'])),
    );
  await database
    .table(relation.one)
    .bulkPut([
      { id: 'known', name: { firstName: 'Ada', lastName: 'Lovelace' } },
    ]);
  const paper = (id: string) =>
    ({
      manuscript: [{ id: 'paper', [`${relation.manyField}Id`]: id }],
    }) as PaperRecords;

  const names = await readLinkedNames(database, [
    paper('known'),
    paper('lost'),
  ]);
  expect([...names]).toEqual([['known', 'Ada Lovelace']]);
  await database.delete();
});
