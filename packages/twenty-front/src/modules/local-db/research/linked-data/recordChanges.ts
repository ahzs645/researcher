import { type Dexie } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { PaperChangedError } from '@/local-db/research/replaceCombinedFigures';

// Writes to several records at once, all or none, with a way back.

export type PlannedRecordChange = {
  objectName: string;
  id: string;
  // The fields the change was worked out from, as they were then.
  expected: Record<string, unknown>;
  values: Record<string, unknown>;
};

export type ChangedRecord = {
  objectName: string;
  before: DataSourceRecord;
  after: DataSourceRecord;
};

const isSameField = (stored: unknown, expected: unknown): boolean =>
  (stored ?? '') === (expected ?? '');

const tablesFor = (database: Dexie, changes: { objectName: string }[]) =>
  [...new Set(changes.map(({ objectName }) => objectName))].map((objectName) =>
    database.table<DataSourceRecord, string>(objectName),
  );

export const applyRecordChanges = async (
  database: Dexie,
  changes: PlannedRecordChange[],
): Promise<ChangedRecord[]> => {
  if (changes.length === 0) return [];
  return database.transaction('rw', tablesFor(database, changes), async () => {
    const changed: ChangedRecord[] = [];
    const updatedAt = new Date().toISOString();
    for (const { objectName, id, expected, values } of changes) {
      const table = database.table<DataSourceRecord, string>(objectName);
      const before = await table.get(id);
      if (
        before === undefined ||
        typeof before.deletedAt === 'string' ||
        Object.entries(expected).some(
          ([fieldName, value]) => !isSameField(before[fieldName], value),
        )
      ) {
        throw new PaperChangedError(
          'The paper or its data were changed in the meantime, so nothing was written. Look at the changes again.',
        );
      }
      const after = { ...before, ...values, updatedAt };
      await table.put(after);
      changed.push({ objectName, before, after });
    }
    return changed;
  });
};

export const undoRecordChanges = async (
  database: Dexie,
  changed: ChangedRecord[],
): Promise<void> => {
  if (changed.length === 0) return;
  await database.transaction('rw', tablesFor(database, changed), async () => {
    for (const { objectName, after } of changed) {
      const stored = await database
        .table<DataSourceRecord, string>(objectName)
        .get(after.id);
      if (stored?.updatedAt !== after.updatedAt) {
        throw new PaperChangedError(
          'The paper was edited since, so this can no longer be undone here. The version before it is in History.',
        );
      }
    }
    const updatedAt = new Date().toISOString();
    for (const { objectName, before } of changed) {
      await database.table(objectName).put({ ...before, updatedAt });
    }
  });
};
