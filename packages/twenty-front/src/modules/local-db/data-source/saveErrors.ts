// Said to a person who has just lost a save, so each names what to do next.
// GraphQL keeps only the message of an error, so the message is what tells
// these apart from unexpected ones further up.
export const STORAGE_FULL_MESSAGE =
  'This was not saved: the browser has no storage space left for Researcher. Keep this tab open, free some disk space or delete large pictures, then save again.';
export const DATABASE_CLOSED_MESSAGE =
  'This was not saved: Researcher was updated or reset in another tab. Copy your unsaved text, then reload this page.';
export const STALE_SAVE_MESSAGE =
  'This was not saved: it was changed in another tab in the meantime. Reload to see the other version.';

const PLAIN_MESSAGES = [
  STORAGE_FULL_MESSAGE,
  DATABASE_CLOSED_MESSAGE,
  STALE_SAVE_MESSAGE,
];

const hasErrorName = (error: unknown, name: string): boolean => {
  if (typeof error !== 'object' || error === null) return false;
  const { name: ownName, inner } = error as { name?: unknown; inner?: unknown };

  return ownName === name || hasErrorName(inner, name);
};

export const isStorageFullError = (error: unknown): boolean =>
  hasErrorName(error, 'QuotaExceededError') ||
  // Firefox's older name for it.
  hasErrorName(error, 'NS_ERROR_DOM_QUOTA_REACHED');

export const withPlainSaveErrors = async <TResult>(
  save: () => Promise<TResult>,
): Promise<TResult> => {
  try {
    return await save();
  } catch (error) {
    if (isStorageFullError(error)) throw new Error(STORAGE_FULL_MESSAGE);
    if (hasErrorName(error, 'DatabaseClosedError')) {
      throw new Error(DATABASE_CLOSED_MESSAGE);
    }
    throw error;
  }
};

export const describeSaveError = (error: unknown, fallback: string): string => {
  const message = error instanceof Error ? error.message : '';

  return PLAIN_MESSAGES.find((plain) => message.includes(plain)) ?? fallback;
};
