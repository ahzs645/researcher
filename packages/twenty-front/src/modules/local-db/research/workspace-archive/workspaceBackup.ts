import Dexie from 'dexie';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import {
  createResearchHistoryStore,
  getResearchHistoryStore,
  researchHistoryDatabaseName,
} from '@/local-db/research/history/researchHistoryStore';

import { type WorkspaceArchiveManifest } from './workspaceArchiveFormat';
import {
  type BackupFolderState,
  createWorkspaceBackupStore,
  getWorkspaceBackupStore,
  type LastBackup,
  workspaceBackupDatabaseName,
} from './workspaceBackupStore';
import { fingerprintWorkspace } from './workspaceDatabase';
import {
  exportWorkspace,
  type WorkspaceExportResult,
  exportWorkspaceZip,
} from './workspaceExport';
import {
  createWorkspaceFolderWriter,
  type WorkspaceFolder,
  type WorkspaceFolderCheck,
} from './workspaceFolder';
import {
  applyWorkspaceImport,
  type WorkspaceImportResult,
  type WorkspaceImportReview,
  type WorkspaceImportStores,
} from './workspaceImport';
import { type MergeChoice, type MergeEntry } from './workspaceMergePlan';

type WorkspaceMode = 'SOLO' | 'LAB';

// The workspace open in this tab, or the demo when that is what is open.
export const getWorkspaceStores = (): WorkspaceImportStores => {
  const { db } = getBridgeDataSource();
  return {
    database: db,
    history: getResearchHistoryStore(db.name),
    backup: getWorkspaceBackupStore(db.name),
  };
};

export const workspaceBackupFilename = (now = new Date()): string =>
  `researcher-workspace-${now.toISOString().slice(0, 10)}.zip`;

export type BackupStatus = {
  lastBackup?: LastBackup;
  hasChanges: boolean;
  hasPapers: boolean;
};

export const readBackupStatus = async ({
  database,
  backup,
}: WorkspaceImportStores): Promise<BackupStatus> => {
  const lastBackup = await backup.getLastBackup();
  return {
    ...(lastBackup === undefined ? {} : { lastBackup }),
    hasChanges:
      lastBackup?.fingerprint !== (await fingerprintWorkspace(database)),
    hasPapers: (await database.table('manuscript').count()) > 0,
  };
};

const rememberBackup = async (
  { backup }: WorkspaceImportStores,
  recordVersions: WorkspaceExportResult['recordVersions'],
  lastBackup: LastBackup,
): Promise<void> => {
  await backup.setRecordVersions(recordVersions);
  await backup.setLastBackup(lastBackup);
};

export type WorkspaceBackupFile = {
  filename: string;
  zip: Blob;
  // True when the browser had no room for new save points. The records are all
  // in the file.
  isStorageFull: boolean;
};

export type PreparedWorkspaceBackup = WorkspaceBackupFile & {
  fingerprint: string;
  // Counts as the last backup from here on. For a file that still has to reach
  // a safe place, call this once it has.
  confirm: (place?: Pick<LastBackup, 'cloudName'>) => Promise<void>;
};

export const prepareWorkspaceBackup = async (
  stores: WorkspaceImportStores,
  workspaceMode?: WorkspaceMode,
): Promise<PreparedWorkspaceBackup> => {
  // Taken first: an edit made while the file is written counts as a change.
  const fingerprint = await fingerprintWorkspace(stores.database);
  const { zip, recordVersions, isStorageFull } = await exportWorkspaceZip({
    stores,
    workspaceMode,
  });
  const now = new Date();
  return {
    filename: workspaceBackupFilename(now),
    zip,
    isStorageFull,
    fingerprint,
    confirm: (place) =>
      rememberBackup(stores, recordVersions, {
        at: now.toISOString(),
        fingerprint,
        ...place,
      }),
  };
};

export const backUpWorkspaceToFile = async (
  stores: WorkspaceImportStores,
  workspaceMode?: WorkspaceMode,
): Promise<WorkspaceBackupFile> => {
  const { filename, zip, isStorageFull, confirm } =
    await prepareWorkspaceBackup(stores, workspaceMode);
  await confirm();
  return { filename, zip, isStorageFull };
};

export const backUpWorkspaceToFolder = async ({
  stores,
  workspaceMode,
  chosen,
  folder,
  check,
}: {
  stores: WorkspaceImportStores;
  workspaceMode?: WorkspaceMode;
  chosen: BackupFolderState['handle'];
  folder: WorkspaceFolder;
  check: WorkspaceFolderCheck;
}): Promise<{ manifest: WorkspaceArchiveManifest; isStorageFull: boolean }> => {
  const fingerprint = await fingerprintWorkspace(stores.database);
  const writer = createWorkspaceFolderWriter(folder, check);
  const { manifest, recordVersions, isStorageFull } = await exportWorkspace({
    stores,
    workspaceMode,
    sink: writer.sink,
  });
  await writer.finish(manifest);
  await rememberBackup(stores, recordVersions, {
    at: new Date().toISOString(),
    fingerprint,
    folderName: folder.label,
  });
  await stores.backup.setFolder({
    handle: chosen,
    manifestChecksum: manifest.checksum,
  });
  return { manifest, isStorageFull };
};

const isUntouchedOriginal = (
  { local }: WorkspaceImportReview,
  { objectName, recordId }: MergeEntry,
): boolean => {
  const hash = local.records.get(objectName)?.get(recordId)?.hash;
  return (
    hash !== undefined &&
    hash === local.recordVersions[objectName]?.[recordId]?.builtIn
  );
};

// Nothing here yet but what every new workspace starts with.
export const isUnusedWorkspace = ({
  local,
}: Pick<WorkspaceImportReview, 'local'>): boolean =>
  [...local.records].every(([objectName, records]) =>
    [...records].every(
      ([recordId, { hash }]) =>
        hash === local.recordVersions[objectName]?.[recordId]?.builtIn,
    ),
  );

// Imports a workspace, and remembers it as backed up when the file holds
// everything that is here afterwards.
export const importWorkspace = async ({
  stores,
  review,
  choices,
  sourceName,
}: {
  stores: WorkspaceImportStores;
  review: WorkspaceImportReview;
  choices: ReadonlyMap<string, MergeChoice>;
  sourceName: string;
}): Promise<WorkspaceImportResult> => {
  const result = await applyWorkspaceImport({
    stores,
    review,
    choices,
    sourceName,
  });
  const isAllInTheFile = review.plan.entries.every(
    (entry) =>
      ['SAME', 'ADD', 'UPDATE', 'DELETE'].includes(entry.decision) ||
      (entry.decision === 'ASK' && choices.get(entry.key) === 'THEIRS') ||
      isUntouchedOriginal(review, entry),
  );
  if (
    review.incoming.scope === 'WORKSPACE' &&
    result.historyError === undefined &&
    isAllInTheFile
  ) {
    await stores.backup.setLastBackup({
      at: new Date().toISOString(),
      fingerprint: await fingerprintWorkspace(stores.database),
    });
  }
  return result;
};

// For a page that runs before the app does, such as the one that asks before a
// workspace is erased. Opens the workspace by name, without changing how it is
// stored, and closes it again.
export const backUpStoredWorkspace = async (
  recordsDatabaseName: string,
  workspaceMode?: WorkspaceMode,
): Promise<WorkspaceBackupFile> => {
  if (!(await Dexie.exists(recordsDatabaseName))) {
    throw new Error('There is no workspace to copy');
  }
  const database = new Dexie(recordsDatabaseName);
  const history = createResearchHistoryStore(
    researchHistoryDatabaseName(recordsDatabaseName),
  );
  const backup = createWorkspaceBackupStore(
    workspaceBackupDatabaseName(recordsDatabaseName),
  );
  try {
    await database.open();
    return await backUpWorkspaceToFile(
      { database, history, backup },
      workspaceMode,
    );
  } finally {
    database.close();
    history.close();
    backup.close();
  }
};
