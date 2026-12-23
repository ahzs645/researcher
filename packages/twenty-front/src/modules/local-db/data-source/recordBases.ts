import { type DataSourceRecord } from 'twenty-shared/data-source';

import { type SaveConflictField } from '@/local-db/data-source/saveConflicts';
import { isDeeplyEqual } from '~/utils/isDeeplyEqual';

type FieldValues = Record<string, unknown>;

// Never typed by a person, so a difference is not worth a question.
const UNCOMPARED_FIELDS = new Set([
  'id',
  'position',
  'orderIndex',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'createdBy',
  'updatedBy',
]);

// Follows the text it is counted from.
const DERIVED_FIELDS: Record<string, string> = { wordCount: 'content' };

export type HeldBase = {
  rebase: (values: FieldValues) => void;
  release: () => void;
};

// What this tab believes each record holds, so a save can tell whether another
// tab changed the same thing in the meantime. A form that keeps text for a
// while holds the values it started from, because the record can be read again
// behind it.
export const createRecordBases = () => {
  const seen = new Map<string, DataSourceRecord>();
  const writtenAt = new Map<string, number>();
  const held = new Map<string, FieldValues[]>();
  let clock = 0;

  const keyOf = (objectName: string, id: string) => `${objectName}/${id}`;

  const baseOf = (
    objectName: string,
    id: string,
    field: string,
  ): { value: unknown } | null => {
    const key = keyOf(objectName, id);
    const holder = held.get(key)?.findLast((values) => field in values);
    if (holder !== undefined) return { value: holder[field] };
    const record = seen.get(key);
    return record === undefined ? null : { value: record[field] };
  };

  return {
    startReading: (): number => (clock += 1),

    // A read that began before this tab's own latest write is out of date.
    noteRead: (
      objectName: string,
      records: DataSourceRecord[],
      startedAt: number,
    ): void => {
      for (const record of records) {
        const key = keyOf(objectName, record.id);
        if ((writtenAt.get(key) ?? 0) < startedAt) seen.set(key, record);
      }
    },

    // Only the fields this tab wrote move a form's starting point: the form
    // does not show what another tab changed beside them.
    noteWritten: (
      objectName: string,
      record: DataSourceRecord,
      writtenFields: string[] = [],
    ): void => {
      const key = keyOf(objectName, record.id);
      writtenAt.set(key, (clock += 1));
      seen.set(key, record);
      for (const values of held.get(key) ?? []) {
        for (const field of writtenFields) {
          if (field in values) values[field] = record[field];
        }
      }
    },

    hold: (objectName: string, id: string, values: FieldValues): HeldBase => {
      const key = keyOf(objectName, id);
      const entry = { ...values };
      held.set(key, [...(held.get(key) ?? []), entry]);
      return {
        rebase: (nextValues) => void Object.assign(entry, nextValues),
        release: () => {
          const rest = (held.get(key) ?? []).filter((other) => other !== entry);
          if (rest.length === 0) held.delete(key);
          else held.set(key, rest);
        },
      };
    },

    wasLive: (objectName: string, id: string): boolean => {
      const record = seen.get(keyOf(objectName, id));
      return record !== undefined && !record.deletedAt;
    },

    // Sorts a save's fields into those to write and those to ask about.
    // `answered` holds what the other tab's values were when the person chose
    // to replace them.
    compare: (
      objectName: string,
      existing: DataSourceRecord,
      input: FieldValues,
      answered: FieldValues,
    ): { input: FieldValues; conflicts: SaveConflictField[] } => {
      const next = { ...input };
      const conflicts: SaveConflictField[] = [];
      const leaveAlone = (field: string) => {
        delete next[field];
        for (const [derived, source] of Object.entries(DERIVED_FIELDS)) {
          if (source === field) delete next[derived];
        }
      };

      for (const [field, mine] of Object.entries(input)) {
        if (UNCOMPARED_FIELDS.has(field) || field in DERIVED_FIELDS) continue;
        // Numbers and switches are quick to set again, so the last one wins.
        if (typeof mine === 'number' || typeof mine === 'boolean') continue;
        const base =
          field in answered
            ? { value: answered[field] }
            : baseOf(objectName, existing.id, field);
        const theirs = existing[field];
        if (
          base === null ||
          isDeeplyEqual(theirs ?? null, base.value ?? null) ||
          isDeeplyEqual(theirs ?? null, mine ?? null)
        ) {
          continue;
        }
        // Not touched here, so the other tab's change stands.
        if (isDeeplyEqual(mine ?? null, base.value ?? null)) {
          leaveAlone(field);
          continue;
        }
        conflicts.push({ name: field, mine, theirs });
      }
      return { input: next, conflicts };
    },

    leaveOut: (input: FieldValues, fields: string[]): FieldValues =>
      Object.fromEntries(
        Object.entries(input).filter(
          ([field]) =>
            !fields.includes(field) &&
            !fields.includes(DERIVED_FIELDS[field] ?? ''),
        ),
      ),
  };
};
