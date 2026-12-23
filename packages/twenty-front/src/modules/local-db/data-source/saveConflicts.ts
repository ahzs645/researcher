import { type DataSourceRecord } from 'twenty-shared/data-source';

import { STALE_SAVE_MESSAGE } from '@/local-db/data-source/saveErrors';

export type SaveConflictField = {
  name: string;
  mine: unknown;
  theirs: unknown;
};

// This tab is saving text that was changed (or whose record was deleted) in
// another tab since this tab last read it.
export type SaveConflict = {
  kind: 'CHANGED' | 'DELETED';
  objectName: string;
  record: DataSourceRecord;
  fields: SaveConflictField[];
};

export type SaveConflictChoice = 'MINE' | 'THEIRS';

type SaveConflictResolver = (
  conflict: SaveConflict,
) => Promise<SaveConflictChoice>;

let resolver: SaveConflictResolver | null = null;

// The screen that shows both versions. The save waits for its answer.
export const setSaveConflictResolver = (
  nextResolver: SaveConflictResolver | null,
): void => {
  resolver = nextResolver;
};

// Without a screen to ask on, the save is refused rather than made silently.
export const askSaveConflict = (
  conflict: SaveConflict,
): Promise<SaveConflictChoice> =>
  resolver === null
    ? Promise.reject(new Error(STALE_SAVE_MESSAGE))
    : resolver(conflict);
