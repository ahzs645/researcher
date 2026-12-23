import { type Dexie } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { RESEARCH_RELATIONS } from '@/local-db/research/researchRelations';

import { type LinkedNames } from './researchHistoryCompareFields';
import {
  DATASET_OBJECT_NAME,
  isPaperObjectName,
  type PaperRecords,
} from './researchHistoryPaperRecords';

const nameOf = (record: DataSourceRecord): string => {
  const { name } = record;
  if (typeof name === 'string') return name.trim();
  if (typeof name !== 'object' || name === null) return '';
  const { firstName, lastName } = name as {
    firstName?: unknown;
    lastName?: unknown;
  };
  return [firstName, lastName]
    .filter((part) => typeof part === 'string' && part.length > 0)
    .join(' ');
};

// Names of the people, projects and data sets the papers point at. People and
// projects are not part of a save point, and older ones hold no data sets
// either, so the names are those of today.
export const readLinkedNames = async (
  database: Dexie,
  papers: PaperRecords[],
): Promise<LinkedNames> => {
  const names = new Map<string, string>();
  for (const { one, many, manyField } of RESEARCH_RELATIONS) {
    if (
      !isPaperObjectName(many) ||
      (isPaperObjectName(one) && one !== DATASET_OBJECT_NAME)
    ) {
      continue;
    }
    const ids = papers.flatMap((paperRecords) =>
      (paperRecords[many] ?? []).flatMap((record) => {
        const id = record[`${manyField}Id`];
        return typeof id === 'string' && id.length > 0 ? [id] : [];
      }),
    );
    if (ids.length === 0) continue;
    const records: Array<DataSourceRecord | undefined> = await database
      .table(one)
      .bulkGet([...new Set(ids)]);
    for (const record of records) {
      if (record === undefined) continue;
      const name = nameOf(record);
      names.set(record.id, name.length > 0 ? name : 'Untitled');
    }
  }
  return names;
};
