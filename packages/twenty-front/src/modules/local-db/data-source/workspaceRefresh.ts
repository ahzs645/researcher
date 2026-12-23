type Listener = (recordIds: ReadonlySet<string>) => void;

const listeners = new Set<Listener>();

// Sent once the records on screen have been read again after another tab, or a
// direct write, changed them. Forms start over from the new values then.
export const announceWorkspaceRefresh = (
  recordIds: ReadonlySet<string>,
): void => {
  for (const listener of listeners) listener(recordIds);
};

export const subscribeToWorkspaceRefresh = (
  listener: Listener,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
