import { hashBytes } from '@/local-db/research/history/researchHistoryHash';

import { WorkspaceArchiveError } from '@/local-db/research/workspace-archive/workspaceArchiveFormat';
import {
  type PreparedWorkspaceBackup,
  prepareWorkspaceBackup,
} from '@/local-db/research/workspace-archive/workspaceBackup';
import { fingerprintWorkspace } from '@/local-db/research/workspace-archive/workspaceDatabase';
import { type WorkspaceImportStores } from '@/local-db/research/workspace-archive/workspaceImport';
import {
  CloudBackupError,
  type CloudBackupErrorCode,
  type CloudBackupFile,
  type CloudBackupService,
  type CloudUpload,
} from './cloudBackupService';
import {
  type CloudBackupState,
  cloudBackupFilename,
  describeBrowser,
  findBackupsToTrash,
  findUnseenBackups,
  isAutoSaveDue,
  settleFiles,
} from './cloudBackupState';
import { runInOneTab } from './runInOneTab';

export type CloudActivity =
  | { kind: 'CONNECTING' | 'LOOKING' | 'PREPARING' | 'CHECKING' }
  | { kind: 'SENDING'; percent: number };

export type CloudBackupFailure =
  | { code: CloudBackupErrorCode }
  // The workspace itself could not be packed. The archive code words its own
  // problems for the author.
  | { code: 'EXPORT_FAILED'; text?: string };

export type CloudBackupSnapshot = {
  // Null until it has been read.
  settings: CloudBackupState | null;
  isConnected: boolean;
  activity: CloudActivity | null;
  error: CloudBackupFailure | null;
  // An upload that stopped half way and can be carried on.
  stoppedUpload: { percent: number } | null;
  // Newer backups of other browsers, found while saving. Nothing was sent.
  unseen: CloudBackupFile[];
  files: CloudBackupFile[] | null;
  // Goes with the last save that worked.
  remark: {
    isNewFolder: boolean;
    isTidyingFailed: boolean;
    isStorageFull: boolean;
  } | null;
};

export type CloudBackup = ReturnType<typeof createCloudBackup>;

const PASSING_ERRORS: readonly (string | undefined)[] = [
  'OFFLINE',
  'INTERRUPTED',
  'BUSY',
];
// After a failure an automatic save waits this long before it tries again.
const RETRY_AFTER = 5 * 60_000;

type PendingUpload = {
  prepared: PreparedWorkspaceBackup;
  at: Date;
  upload: CloudUpload;
  settledFileIds: string[];
};

// Saving to a service on the internet, from the first question to the last
// check. It outlives the page that shows it, so a save goes on while the author
// is back at work.
export const createCloudBackup = ({
  service,
  getStores,
  getWorkspaceMode,
  getClientId,
  now = Date.now,
  runAlone = runInOneTab,
}: {
  service: CloudBackupService;
  getStores: () => WorkspaceImportStores;
  getWorkspaceMode: () => Promise<'SOLO' | 'LAB' | undefined>;
  // Built into the site. The author's own takes its place.
  getClientId: () => string | undefined;
  now?: () => number;
  runAlone?: typeof runInOneTab;
}) => {
  let snapshot: CloudBackupSnapshot = {
    settings: null,
    isConnected: false,
    activity: null,
    error: null,
    stoppedUpload: null,
    unseen: [],
    files: null,
    remark: null,
  };
  let pending: PendingUpload | null = null;
  let connecting: AbortController | null = null;
  let failedAt: number | null = null;
  const listeners = new Set<() => void>();

  const show = (changes: Partial<CloudBackupSnapshot>) => {
    snapshot = {
      ...snapshot,
      isConnected: service.isConnected(),
      ...changes,
    };
    for (const listener of listeners) listener();
  };

  const updateSettings = async (
    change: (current: CloudBackupState) => CloudBackupState,
  ): Promise<CloudBackupState> => {
    const settings = await getStores().backup.updateCloudState(change);
    show({ settings });
    return settings;
  };

  const percentOf = ({ zip, sentBytes }: CloudUpload): number =>
    zip.size === 0 ? 0 : Math.floor((sentBytes / zip.size) * 100);

  const showFailure = (error: unknown) => {
    failedAt = now();
    show({
      activity: null,
      error:
        error instanceof CloudBackupError
          ? { code: error.code }
          : {
              code: 'EXPORT_FAILED',
              ...(error instanceof WorkspaceArchiveError
                ? { text: error.message }
                : {}),
            },
      stoppedUpload:
        pending === null ? null : { percent: percentOf(pending.upload) },
    });
  };

  const readFiles = async (): Promise<CloudBackupFile[]> => {
    const files = await service.list();
    show({ files });
    return files;
  };

  const tidy = async (settings: CloudBackupState): Promise<boolean> => {
    try {
      for (const file of findBackupsToTrash(await readFiles(), settings)) {
        await service.moveToTrash(file);
      }
      if (settings.keep.isOn) await readFiles();
      return true;
    } catch {
      return false;
    }
  };

  const send = async ({
    prepared,
    at,
    upload,
    settledFileIds,
  }: PendingUpload): Promise<void> => {
    show({
      activity: { kind: 'SENDING', percent: percentOf(upload) },
      error: null,
      stoppedUpload: null,
    });
    const { file, isNewFolder } = await service.upload(upload, () => {
      const percent = percentOf(upload);
      show({
        activity:
          percent === 100 ? { kind: 'CHECKING' } : { kind: 'SENDING', percent },
      });
    });
    pending = null;
    failedAt = null;
    // Only now is there a backup.
    await prepared.confirm({ cloudName: service.name });
    const hadSaved = snapshot.settings?.lastSave !== undefined;
    const settings = await updateSettings((current) =>
      settleFiles(
        {
          ...current,
          lastSave: {
            at: at.toISOString(),
            fingerprint: prepared.fingerprint,
            fileId: file.id,
          },
        },
        settledFileIds,
      ),
    );
    const isTidy = await tidy(settings);
    show({
      activity: null,
      unseen: [],
      remark: {
        isNewFolder: isNewFolder && hadSaved,
        isTidyingFailed: !isTidy && settings.keep.isOn,
        isStorageFull: prepared.isStorageFull,
      },
    });
  };

  const runSave = async (
    operation: () => Promise<void>,
    isAutomatic = false,
  ): Promise<void> => {
    if (snapshot.activity !== null) return;
    show({ activity: { kind: 'LOOKING' }, error: null, remark: null });
    try {
      const isFree = await runAlone(
        `researcher-cloud-save:${getStores().database.name}`,
        operation,
      );
      if (!isFree && !isAutomatic) throw new CloudBackupError('ANOTHER_TAB');
      show({ activity: null });
    } catch (error) {
      showFailure(error);
    }
  };

  const save = ({
    isAutomatic = false,
    ignoresUnseen = false,
  }: { isAutomatic?: boolean; ignoresUnseen?: boolean } = {}): Promise<void> =>
    runSave(async () => {
      const stores = getStores();
      pending = null;
      const settings = await updateSettings((current) => current);
      // Another tab may have saved while this one waited for its turn.
      if (
        isAutomatic &&
        !isAutoSaveDue(settings, {
          fingerprint: await fingerprintWorkspace(stores.database),
          now: now(),
        })
      ) {
        return;
      }
      const unseen = findUnseenBackups(await readFiles(), settings);
      if (unseen.length > 0 && !ignoresUnseen) {
        show({ unseen });
        return;
      }
      show({ activity: { kind: 'PREPARING' } });
      const at = new Date(now());
      const prepared = await prepareWorkspaceBackup(
        stores,
        await getWorkspaceMode(),
      );
      pending = {
        prepared,
        at,
        upload: {
          name: cloudBackupFilename(at),
          zip: prepared.zip,
          details: {
            browserId: settings.browserId,
            browserName: describeBrowser(navigator.userAgent),
            sha256: await hashBytes(
              new Uint8Array(await prepared.zip.arrayBuffer()),
            ),
          },
          sentBytes: 0,
        },
        settledFileIds: unseen.map(({ id }) => id),
      };
      await send(pending);
    }, isAutomatic);

  const continueUpload = (): Promise<void> =>
    runSave(async () => {
      if (pending !== null) await send(pending);
    });

  return {
    service,
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getClientId: () => snapshot.settings?.clientId ?? getClientId(),
    load: async () => {
      await updateSettings((current) => current);
    },
    connect: async ({
      isOtherAccount = false,
      savesNext = false,
    }: {
      isOtherAccount?: boolean;
      savesNext?: boolean;
    } = {}): Promise<void> => {
      const clientId = snapshot.settings?.clientId ?? getClientId();
      if (clientId === undefined || snapshot.activity !== null) return;
      connecting = new AbortController();
      show({ activity: { kind: 'CONNECTING' }, error: null });
      try {
        const account = await service.connect({
          clientId,
          accountHint: isOtherAccount
            ? undefined
            : snapshot.settings?.account?.email,
          signal: connecting.signal,
        });
        await updateSettings((current) => ({
          ...current,
          account,
          // What another account holds says nothing about this one.
          ...(current.account?.email === account.email
            ? {}
            : { lastSave: undefined }),
        }));
        failedAt = null;
        show({ activity: { kind: 'LOOKING' } });
        await readFiles();
        show({ activity: null });
        // This is what the permission was asked for.
        if (pending !== null) await continueUpload();
        else if (savesNext) await save();
      } catch (error) {
        showFailure(error);
      } finally {
        connecting = null;
      }
    },
    cancelConnecting: () => connecting?.abort(),
    // False when the service still lists the permission.
    disconnect: async (): Promise<boolean> => {
      pending = null;
      const isWithdrawn = await service.disconnect();
      await updateSettings((current) => ({
        ...current,
        account: undefined,
        lastSave: undefined,
        autoSave: { ...current.autoSave, isOn: false },
      }));
      show({
        error: null,
        files: null,
        unseen: [],
        remark: null,
        stoppedUpload: null,
      });
      return isWithdrawn;
    },
    save,
    continueUpload,
    dropUpload: () => {
      pending = null;
      show({ stoppedUpload: null, error: null });
    },
    refreshFiles: async (): Promise<void> => {
      if (snapshot.activity !== null) return;
      show({ activity: { kind: 'LOOKING' }, error: null });
      try {
        await readFiles();
        show({ activity: null });
      } catch (error) {
        showFailure(error);
      }
    },
    setClientId: (clientId: string | undefined) =>
      updateSettings((current) => ({ ...current, clientId })),
    setAutoSave: (changes: Partial<CloudBackupState['autoSave']>) =>
      updateSettings((current) => ({
        ...current,
        autoSave: { ...current.autoSave, ...changes },
      })),
    setKeep: (changes: Partial<CloudBackupState['keep']>) =>
      updateSettings((current) => ({
        ...current,
        keep: { ...current.keep, ...changes },
      })),
    // Called every so often while the app is open. Never opens a window.
    checkAutoSave: async (): Promise<void> => {
      if (snapshot.activity !== null) return;
      const { backup, database } = getStores();
      const settings = await backup.getCloudState();
      if (
        snapshot.isConnected !== service.isConnected() ||
        JSON.stringify(settings) !== JSON.stringify(snapshot.settings)
      ) {
        // The permission ran out, or another tab changed something.
        show({ settings });
      }
      if (!service.isConnected() || navigator.onLine === false) return;
      if (pending !== null) {
        if (PASSING_ERRORS.includes(snapshot.error?.code)) {
          await continueUpload();
        }
        return;
      }
      if (
        !settings.autoSave.isOn ||
        snapshot.unseen.length > 0 ||
        (failedAt !== null && now() - failedAt < RETRY_AFTER) ||
        (await database.table('manuscript').count()) === 0
      ) {
        return;
      }
      const fingerprint = await fingerprintWorkspace(database);
      if (isAutoSaveDue(settings, { fingerprint, now: now() })) {
        await save({ isAutomatic: true });
      }
    },
  };
};
