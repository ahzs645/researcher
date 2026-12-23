// What this tab is saving right now and which changes it could not save, so a
// screen never says "Saved" on the strength of one form alone.

type FieldValues = Record<string, unknown>;

type FailedUpdate = {
  input: FieldValues;
  retry: (input: FieldValues) => Promise<unknown>;
};

type SaveActivityEvent =
  | { kind: 'CHANGED' }
  | { kind: 'SAVED' }
  | { kind: 'FAILED'; error: unknown };

type Listener = (event: SaveActivityEvent) => void;

const listeners = new Set<Listener>();
const failedUpdates = new Map<string, FailedUpdate>();
let pendingCount = 0;

const emit = (event: SaveActivityEvent) => {
  for (const listener of listeners) listener(event);
};

// Nothing can be saved to a record that no longer exists, so there is nothing
// to keep trying either.
export class RecordNotFoundError extends Error {}

export const subscribeToSaveActivity = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getSaveActivity = () => ({
  isSaving: pendingCount > 0,
  hasFailed: failedUpdates.size > 0,
});

export const trackDataSourceSave = async <TResult>(
  save: () => Promise<TResult>,
): Promise<TResult> => {
  pendingCount += 1;
  emit({ kind: 'CHANGED' });
  let outcome: SaveActivityEvent = { kind: 'SAVED' };
  try {
    return await save();
  } catch (error) {
    outcome = { kind: 'FAILED', error };
    throw error;
  } finally {
    pendingCount -= 1;
    emit(outcome);
  }
};

// Remembers the fields that could not be saved until a later save of the same
// fields succeeds.
export const trackDataSourceUpdate = <TResult>(
  key: string,
  input: FieldValues,
  save: (input: FieldValues) => Promise<TResult>,
): Promise<TResult> =>
  trackDataSourceSave(async () => {
    const forget = () => {
      const failed = failedUpdates.get(key);
      if (failed === undefined) return;
      const rest = Object.fromEntries(
        Object.entries(failed.input).filter(([field]) => !(field in input)),
      );
      if (Object.keys(rest).length === 0) failedUpdates.delete(key);
      else failedUpdates.set(key, { ...failed, input: rest });
    };
    try {
      const result = await save(input);
      forget();
      return result;
    } catch (error) {
      if (error instanceof RecordNotFoundError) {
        failedUpdates.delete(key);
      } else {
        failedUpdates.set(key, {
          input: { ...failedUpdates.get(key)?.input, ...input },
          retry: save,
        });
      }
      throw error;
    }
  });

export const retryFailedUpdates = async (): Promise<void> => {
  await Promise.allSettled(
    [...failedUpdates].map(([key, { input, retry }]) =>
      trackDataSourceUpdate(key, input, retry),
    ),
  );
};

export const forgetFailedUpdates = (): void => {
  failedUpdates.clear();
  emit({ kind: 'CHANGED' });
};
