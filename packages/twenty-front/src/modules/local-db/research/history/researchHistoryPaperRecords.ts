import { type Dexie, type Table } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { paperDatasetIds } from '@/local-db/research/linked-data/paperDatasetIds';
import { RESEARCH_RELATIONS } from '@/local-db/research/researchRelations';
import { OBJECTS_OUTSIDE_PAPER_VERSIONS } from '@/local-db/research/submission/submissionObjectSpecs';

import { ResearchHistoryError } from './researchHistoryErrors';

// Object name to the paper's live records of that object.
export type PaperRecords = Record<string, DataSourceRecord[]>;

export const MANUSCRIPT_OBJECT_NAME = 'manuscript';
export const JOURNAL_TEMPLATE_OBJECT_NAME = 'journalTemplate';
export const DATASET_OBJECT_NAME = 'dataset';

// What a paper owns: every object that points at a manuscript, so a new kind
// of part joins the history without a change here.
export const PAPER_PART_OBJECT_NAMES = RESEARCH_RELATIONS.filter(
  ({ one, many }) =>
    one === MANUSCRIPT_OBJECT_NAME &&
    !OBJECTS_OUTSIDE_PAPER_VERSIONS.includes(many),
).map(({ many }) => many);

// The journal template is shared between papers. It is kept because it decides
// how the paper looked, but a restore never overwrites it.
export const PAPER_OBJECT_NAMES = [
  MANUSCRIPT_OBJECT_NAME,
  ...PAPER_PART_OBJECT_NAMES,
  JOURNAL_TEMPLATE_OBJECT_NAME,
  // Shared too. The data behind its charts and numbers are kept, so a version
  // of the paper can always be traced to what it was made from.
  DATASET_OBJECT_NAME,
];

export const isPaperObjectName = (objectName: string): boolean =>
  PAPER_OBJECT_NAMES.includes(objectName);

export const isLiveRecord = (
  record: DataSourceRecord | undefined,
): record is DataSourceRecord =>
  record !== undefined &&
  (record.deletedAt === null || record.deletedAt === undefined);

export const paperTables = (
  database: Dexie,
): Table<DataSourceRecord, string>[] =>
  PAPER_OBJECT_NAMES.map((objectName) => database.table(objectName));

// Dexie's variadic transaction types expand every table shape, so the call is
// kept behind a narrow signature.
export const runPaperTransaction = <TResult>(
  database: Dexie,
  mode: 'r' | 'rw',
  scope: () => Promise<TResult>,
): Promise<TResult> =>
  (
    database.transaction as unknown as (
      mode: 'r' | 'rw',
      tables: Table<DataSourceRecord, string>[],
      scope: () => Promise<TResult>,
    ) => Promise<TResult>
  ).call(database, mode, paperTables(database), scope);

// Call inside a paper transaction.
export const readPaperRecordsInTransaction = async (
  database: Dexie,
  manuscriptId: string,
): Promise<PaperRecords> => {
  const manuscript: DataSourceRecord | undefined = await database
    .table(MANUSCRIPT_OBJECT_NAME)
    .get(manuscriptId);
  if (!isLiveRecord(manuscript)) {
    throw new ResearchHistoryError(
      'NOT_FOUND',
      'This paper is no longer in the workspace.',
    );
  }
  const paperRecords: PaperRecords = { [MANUSCRIPT_OBJECT_NAME]: [manuscript] };
  for (const objectName of PAPER_PART_OBJECT_NAMES) {
    const parts: DataSourceRecord[] = await database
      .table(objectName)
      .where('manuscriptId')
      .equals(manuscriptId)
      .toArray();
    paperRecords[objectName] = parts.filter(isLiveRecord);
  }
  const journalTemplate: DataSourceRecord | undefined =
    typeof manuscript.targetJournalId === 'string'
      ? await database
          .table(JOURNAL_TEMPLATE_OBJECT_NAME)
          .get(manuscript.targetJournalId)
      : undefined;
  paperRecords[JOURNAL_TEMPLATE_OBJECT_NAME] = isLiveRecord(journalTemplate)
    ? [journalTemplate]
    : [];
  const datasets: (DataSourceRecord | undefined)[] = await database
    .table(DATASET_OBJECT_NAME)
    .bulkGet(paperDatasetIds(manuscript, paperRecords.figure ?? []));
  paperRecords[DATASET_OBJECT_NAME] = datasets.filter(isLiveRecord);
  return paperRecords;
};

export const readPaperRecords = (
  database: Dexie,
  manuscriptId: string,
): Promise<PaperRecords> =>
  runPaperTransaction(database, 'r', () =>
    readPaperRecordsInTransaction(database, manuscriptId),
  );
