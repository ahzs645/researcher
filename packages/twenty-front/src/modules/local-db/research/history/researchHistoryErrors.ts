export type ResearchHistoryErrorCode =
  | 'STORAGE_FULL'
  | 'HASHING_UNAVAILABLE'
  | 'DAMAGED'
  | 'UNKNOWN_FORMAT'
  | 'PAPER_CHANGED'
  | 'HEAD_MOVED'
  | 'NOT_FOUND';

export class ResearchHistoryError extends Error {
  readonly code: ResearchHistoryErrorCode;

  constructor(code: ResearchHistoryErrorCode, message: string) {
    super(message);
    this.name = 'ResearchHistoryError';
    this.code = code;
  }
}

const QUOTA_ERROR_NAMES = new Set([
  'QuotaExceededError',
  'NS_ERROR_DOM_QUOTA_REACHED',
]);

// Dexie reports a full disk as the cause of another error, and a failed bulk
// write as a list of them, so the whole chain is searched.
export const isStorageFullError = (error: unknown, depth = 0): boolean => {
  if (depth > 5 || typeof error !== 'object' || error === null) return false;
  if (error instanceof ResearchHistoryError) {
    return error.code === 'STORAGE_FULL';
  }
  const candidate = error as {
    name?: unknown;
    inner?: unknown;
    cause?: unknown;
    failures?: unknown;
  };
  return (
    QUOTA_ERROR_NAMES.has(String(candidate.name)) ||
    isStorageFullError(candidate.inner, depth + 1) ||
    isStorageFullError(candidate.cause, depth + 1) ||
    (Array.isArray(candidate.failures) &&
      candidate.failures.some((failure) =>
        isStorageFullError(failure, depth + 1),
      ))
  );
};

export const STORAGE_FULL_MESSAGE =
  'The browser has no space left for this site. Your paper is unchanged. Free some space, for example by removing older automatic save points in History, then try again.';

export const describeHistoryError = (error: unknown): string => {
  if (isStorageFullError(error)) return STORAGE_FULL_MESSAGE;
  return error instanceof Error && error.message.length > 0
    ? error.message
    : 'Something went wrong in the paper history.';
};
