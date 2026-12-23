import Dexie, { type Table } from 'dexie';

import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';

import {
  type CloudBackupState,
  createCloudBackupState,
} from './cloud/cloudBackupState';
import {
  type RecordVersionEntry,
  type RecordVersions,
} from './workspaceRecordVersions';

// What this browser remembers about its own exports and imports. It never
// leaves the browser, except for the record versions an archive carries.
//
// Named after the records it is about, so the demo and the author's own
// workspace each have a backup date of their own.
export const workspaceBackupDatabaseName = (
  recordsDatabaseName: string,
): string => `${recordsDatabaseName}-backup`;

export type LastBackup = {
  at: string;
  // The state that was saved, to notice changes made since.
  fingerprint: string;
  // Name of the folder, when it was saved to one and not downloaded.
  folderName?: string;
  // Name of the service, when it was saved to one.
  cloudName?: string;
};

// The folder backups go to, and the version of it this browser last wrote or
// read. Another version there came from somewhere else.
export type BackupFolderState = {
  handle: FileSystemDirectoryHandle;
  manifestChecksum?: ContentHash;
};

type StoredRecordVersions = RecordVersionEntry & {
  objectName: string;
  recordId: string;
};
type StoredState = { key: string; value: unknown };

export type WorkspaceBackupStore = {
  getRecordVersions: () => Promise<RecordVersions>;
  setRecordVersions: (versions: RecordVersions) => Promise<void>;
  getLastBackup: () => Promise<LastBackup | undefined>;
  setLastBackup: (lastBackup: LastBackup) => Promise<void>;
  getFolder: () => Promise<BackupFolderState | undefined>;
  setFolder: (folder: BackupFolderState | undefined) => Promise<void>;
  getCloudState: () => Promise<CloudBackupState>;
  // One transaction, because two tabs may change different settings.
  updateCloudState: (
    change: (current: CloudBackupState) => CloudBackupState,
  ) => Promise<CloudBackupState>;
  close: () => void;
};

export const createWorkspaceBackupStore = (
  databaseName: string,
): WorkspaceBackupStore => {
  const database = new Dexie(databaseName);
  database.version(1).stores({
    recordVersions: '&[objectName+recordId]',
    state: '&key',
  });
  database.on('versionchange', () => database.close());
  const recordVersions: Table<StoredRecordVersions> =
    database.table('recordVersions');
  const state: Table<StoredState, string> = database.table('state');

  const getState = async <TValue>(key: string) =>
    (await state.get(key))?.value as TValue | undefined;
  const setState = async (key: string, value: unknown) => {
    if (value === undefined) await state.delete(key);
    else await state.put({ key, value });
  };
  const updateCloudState = (
    change: (current: CloudBackupState) => CloudBackupState,
  ): Promise<CloudBackupState> =>
    database.transaction('rw', state, async () => {
      const changed = change(
        (await getState<CloudBackupState>('cloud')) ?? createCloudBackupState(),
      );
      await setState('cloud', changed);
      return changed;
    });

  return {
    getRecordVersions: async () => {
      const versions: RecordVersions = {};
      await recordVersions.each(({ objectName, recordId, ...entry }) => {
        (versions[objectName] ??= {})[recordId] = entry;
      });
      return versions;
    },
    setRecordVersions: (versions) =>
      database.transaction('rw', recordVersions, async () => {
        await recordVersions.clear();
        await recordVersions.bulkPut(
          Object.entries(versions).flatMap(([objectName, entries]) =>
            Object.entries(entries).map(([recordId, { versions: known }]) => ({
              objectName,
              recordId,
              versions: known,
            })),
          ),
        );
      }),
    getLastBackup: () => getState<LastBackup>('lastBackup'),
    setLastBackup: (lastBackup) => setState('lastBackup', lastBackup),
    getFolder: () => getState<BackupFolderState>('folder'),
    setFolder: (folder) => setState('folder', folder),
    getCloudState: () => updateCloudState((current) => current),
    updateCloudState,
    close: () => database.close(),
  };
};

const openStores = new Map<string, WorkspaceBackupStore>();

export const getWorkspaceBackupStore = (
  recordsDatabaseName: string,
): WorkspaceBackupStore => {
  const databaseName = workspaceBackupDatabaseName(recordsDatabaseName);
  const store =
    openStores.get(databaseName) ?? createWorkspaceBackupStore(databaseName);
  openStores.set(databaseName, store);
  return store;
};

export const closeWorkspaceBackupForReset = (): void => {
  openStores.forEach((store) => store.close());
  openStores.clear();
};
