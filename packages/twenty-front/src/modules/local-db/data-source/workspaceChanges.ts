export type WorkspaceChange = {
  databaseName: string;
  objectName: string;
  recordIds: string[];
};

type Listener = (change: WorkspaceChange) => void;

const CHANNEL_NAME = 'researcher-workspace-changes';

const listeners = new Set<Listener>();
let channel: BroadcastChannel | null = null;

const getChannel = (): BroadcastChannel | null => {
  if (channel === null && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = ({ data }: MessageEvent<WorkspaceChange>) => {
      for (const listener of listeners) listener(data);
    };
  }
  return channel;
};

// Tells the other tabs what was saved. Code that writes to the database
// without going through the data source calls this itself, with
// `isUnknownHere` so that this tab's open editors look again as well.
export const announceWorkspaceChange = (
  change: WorkspaceChange,
  { isUnknownHere = false }: { isUnknownHere?: boolean } = {},
): void => {
  getChannel()?.postMessage(change);
  if (isUnknownHere) for (const listener of listeners) listener(change);
};

export const subscribeToWorkspaceChanges = (
  databaseName: string,
  listener: Listener,
): (() => void) => {
  getChannel();
  const listenHere: Listener = (change) => {
    if (change.databaseName === databaseName) listener(change);
  };
  listeners.add(listenHere);
  return () => {
    listeners.delete(listenHere);
  };
};
