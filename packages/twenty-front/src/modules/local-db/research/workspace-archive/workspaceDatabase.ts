import type Dexie from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { splitRecord } from '@/local-db/research/history/researchHistoryObjects';
import { getResearchSeedRecords } from '@/local-db/research/researchSeedRecords';

import { type WorkspaceArchiveSource } from './workspaceArchiveBuild';
import {
  isPaperChildObject,
  WORKSPACE_ARCHIVE_OBJECTS,
} from './workspaceArchiveObjects';
import {
  type LocalRecordState,
  type LocalWorkspaceState,
} from './workspaceMergePlan';
import {
  DELETED_VERSION,
  type RecordVersions,
  withRecordVersion,
} from './workspaceRecordVersions';

const tableOf = (database: Dexie, objectName: string) =>
  database.table<DataSourceRecord, string>(objectName);

// A workspace last opened by an older version of the app lacks newer objects.
const storedObjectNames = (database: Dexie): string[] => {
  const tableNames = new Set(database.tables.map(({ name }) => name));
  return WORKSPACE_ARCHIVE_OBJECTS.filter((objectName) =>
    tableNames.has(objectName),
  );
};

// One record at a time: a table of figures can be larger than memory allows.
const forEachRecord = async (
  database: Dexie,
  objectName: string,
  visit: (record: DataSourceRecord) => Promise<void>,
): Promise<void> => {
  const table = tableOf(database, objectName);
  for (const id of await table.toCollection().primaryKeys()) {
    const record = await table.get(id);
    if (record !== undefined) await visit(record);
  }
};

export const createDatabaseRecordSource = (
  database: Dexie,
): Pick<
  WorkspaceArchiveSource,
  'listRecords' | 'listPaperRecords' | 'listRecordsWithoutPaper'
> => {
  const isStored = (objectName: string) =>
    storedObjectNames(database).includes(objectName);
  return {
    listRecords: async (objectName) =>
      isStored(objectName) ? tableOf(database, objectName).toArray() : [],
    listPaperRecords: async (objectName, manuscriptId) =>
      isStored(objectName)
        ? tableOf(database, objectName)
            .where('manuscriptId')
            .equals(manuscriptId)
            .toArray()
        : [],
    listRecordsWithoutPaper: async (objectName, manuscriptIds) =>
      isStored(objectName)
        ? tableOf(database, objectName)
            .filter(
              ({ manuscriptId }) => !manuscriptIds.has(String(manuscriptId)),
            )
            .toArray()
        : [],
  };
};

const labelOf = (record: DataSourceRecord): string =>
  [record.name, record.title, record.refKey].find(
    (value): value is string =>
      typeof value === 'string' && value.trim().length > 0,
  ) ?? 'Untitled';

export const describeLocalRecord = async (
  record: DataSourceRecord,
): Promise<LocalRecordState> => ({
  hash: (await splitRecord(record)).hash,
  isDeleted: typeof record.deletedAt === 'string',
  label: labelOf(record),
  ...(typeof record.manuscriptId === 'string'
    ? { manuscriptId: record.manuscriptId }
    : // How a Word file names its paper.
      typeof record.paperId === 'string'
      ? { manuscriptId: record.paperId }
      : {}),
  ...(typeof record.updatedAt === 'string'
    ? { updatedAt: record.updatedAt }
    : {}),
});

const hasOwnSavePoints = (objectName: string): boolean =>
  objectName === 'manuscript' || isPaperChildObject(objectName);

// The journals and sample records that ship with the app, as it ships them.
export const withBuiltInVersions = async (
  versions: RecordVersions,
  records: LocalWorkspaceState['records'],
): Promise<RecordVersions> => {
  const result: RecordVersions = { ...versions };
  for (const [objectName, seeds] of Object.entries(getResearchSeedRecords())) {
    if (hasOwnSavePoints(objectName)) continue;
    for (const seed of seeds as DataSourceRecord[]) {
      if (records.get(objectName)?.has(seed.id) !== true) continue;
      const known = result[objectName]?.[seed.id];
      result[objectName] = {
        ...result[objectName],
        [seed.id]: {
          versions: known?.versions ?? [],
          builtIn: (await splitRecord(seed)).hash,
        },
      };
    }
  }
  return result;
};

export const readLocalWorkspace = async (
  database: Dexie,
  recordVersions: RecordVersions,
): Promise<LocalWorkspaceState> => {
  const records: LocalWorkspaceState['records'] = new Map();
  for (const objectName of storedObjectNames(database)) {
    const recordsById = new Map<string, LocalRecordState>();
    await forEachRecord(database, objectName, async (record) => {
      recordsById.set(record.id, await describeLocalRecord(record));
    });
    if (recordsById.size > 0) records.set(objectName, recordsById);
  }
  return {
    records,
    recordVersions: await withBuiltInVersions(recordVersions, records),
  };
};

// The versions to remember now that this state is leaving or has arrived.
export const advanceRecordVersions = (
  { records, recordVersions }: LocalWorkspaceState,
  alsoKnown: RecordVersions = {},
): RecordVersions => {
  const result: RecordVersions = {};
  for (const [objectName, recordsById] of records) {
    if (hasOwnSavePoints(objectName)) continue;
    const entries: RecordVersions[string] = {};
    for (const [id, { hash, isDeleted }] of [...recordsById].sort(
      ([first], [second]) => (first < second ? -1 : 1),
    )) {
      const known = recordVersions[objectName]?.[id];
      const theirs = alsoKnown[objectName]?.[id]?.versions ?? [];
      let versions = known?.versions ?? [];
      for (const version of theirs) {
        if (!versions.includes(version)) versions = [...versions, version];
      }
      entries[id] = {
        versions: withRecordVersion(
          versions,
          isDeleted ? DELETED_VERSION : hash,
        ),
        ...(known?.builtIn === undefined ? {} : { builtIn: known.builtIn }),
      };
    }
    result[objectName] = entries;
  }
  return Object.fromEntries(
    Object.entries(result).sort(([first], [second]) =>
      first < second ? -1 : 1,
    ),
  );
};

// Cheap enough to check often: when each kind of record last changed, and how
// many there are.
export const fingerprintWorkspace = async (
  database: Dexie,
): Promise<string> => {
  const parts: string[] = [];
  for (const objectName of storedObjectNames(database)) {
    const table = tableOf(database, objectName);
    const count = await table.count();
    if (count === 0) continue;
    const keys = await table.orderBy('updatedAt').reverse().limit(1).keys();
    parts.push(`${objectName}:${count}:${String(keys[0] ?? '')}`);
  }
  return parts.join('|');
};
