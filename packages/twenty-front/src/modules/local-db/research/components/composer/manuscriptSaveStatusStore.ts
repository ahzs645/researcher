import {
  forgetFailedUpdates,
  getSaveActivity,
  retryFailedUpdates,
  subscribeToSaveActivity,
} from '@/local-db/data-source/saveActivity';

export type ManuscriptSaveState = 'saved' | 'saving' | 'unsaved' | 'failed';

type SaveOperation = () => Promise<unknown>;

type Draft = {
  // Absent for a form that only saves when asked to.
  save?: () => unknown;
  version: number;
};

export const DEFAULT_SAVE_SOURCE = 'form';

// Everything in the composer that holds text which is not stored yet. Each
// form or editor is a source of its own, so that one finishing cannot make the
// header say "Saved" while another still holds text or has failed.
export const createManuscriptSaveStatusStore = () => {
  const drafts = new Map<string, Draft>();
  const failed = new Map<string, SaveOperation>();
  const listeners = new Set<() => void>();
  let pendingCount = 0;
  let version = 0;

  const emit = () => {
    for (const listener of listeners) listener();
  };

  const trackSave = async <TResult>(
    operation: () => Promise<TResult>,
    source: string = DEFAULT_SAVE_SOURCE,
  ): Promise<TResult> => {
    const versionAtStart = drafts.get(source)?.version;
    pendingCount += 1;
    failed.delete(source);
    emit();
    try {
      const result = await operation();
      // Text typed while this was saving is still unsaved.
      if (drafts.get(source)?.version === versionAtStart) drafts.delete(source);
      return result;
    } catch (error) {
      failed.set(source, operation);
      throw error;
    } finally {
      pendingCount -= 1;
      emit();
    }
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    const unsubscribe = subscribeToSaveActivity(listener);
    return () => {
      listeners.delete(listener);
      unsubscribe();
    };
  };

  const getState = (): ManuscriptSaveState => {
    const activity = getSaveActivity();
    if (pendingCount > 0 || activity.isSaving) return 'saving';
    if (failed.size > 0 || activity.hasFailed) return 'failed';
    return drafts.size > 0 ? 'unsaved' : 'saved';
  };

  // Saves everything that can be saved without asking.
  const flush = async (): Promise<void> => {
    await Promise.allSettled(
      [...drafts.values()].map(async ({ save }) => save?.()),
    );
  };

  const waitForRunningSaves = () =>
    new Promise<void>((resolve) => {
      if (getState() !== 'saving') {
        resolve();
        return;
      }
      const unsubscribe = subscribe(() => {
        if (getState() === 'saving') return;
        unsubscribe();
        resolve();
      });
    });

  return {
    subscribe,
    getState,

    // What leaving the page would lose: failed saves, and forms that wait for
    // their button.
    getBlocker: (): 'failed' | 'unsaved' | null =>
      failed.size > 0 || getSaveActivity().hasFailed
        ? 'failed'
        : [...drafts.values()].some(({ save }) => save === undefined)
          ? 'unsaved'
          : null,

    markUnsaved: (
      source: string = DEFAULT_SAVE_SOURCE,
      save?: () => unknown,
    ): void => {
      version += 1;
      drafts.set(source, { save, version });
      emit();
    },

    clearUnsaved: (source: string): void => {
      if (drafts.delete(source)) emit();
    },

    isUnsaved: (source: string): boolean => drafts.has(source),

    flush,

    // Resolves once everything typed so far is stored, and rejects when a save
    // failed: reading the paper then would miss those words. A form that waits
    // for its own button is left out.
    flushPendingEdits: async (): Promise<void> => {
      await flush();
      await waitForRunningSaves();
      if (getState() === 'failed') {
        throw new Error(
          'Your last change could not be saved yet. Retry that save first.',
        );
      }
    },

    discard: (): void => {
      drafts.clear();
      failed.clear();
      forgetFailedUpdates();
      emit();
    },

    retry: async (): Promise<void> => {
      await Promise.allSettled(
        [...failed].map(([source, operation]) => trackSave(operation, source)),
      );
      await retryFailedUpdates();
    },

    trackSave,
  };
};

export type ManuscriptSaveStatusStore = ReturnType<
  typeof createManuscriptSaveStatusStore
>;
