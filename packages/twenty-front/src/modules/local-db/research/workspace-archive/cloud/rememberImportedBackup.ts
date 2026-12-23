import { readBackupStatus } from '@/local-db/research/workspace-archive/workspaceBackup';
import { type WorkspaceImportStores } from '@/local-db/research/workspace-archive/workspaceImport';
import { settleFiles } from './cloudBackupState';

// After an import from the internet: this backup needs no question any more,
// and when it holds everything that is here, nothing needs saving either.
export const rememberImportedBackup = async (
  stores: WorkspaceImportStores,
  fileId: string,
): Promise<void> => {
  const { lastBackup, hasChanges } = await readBackupStatus(stores);
  await stores.backup.updateCloudState((current) => ({
    ...settleFiles(current, [fileId]),
    ...(lastBackup === undefined || hasChanges
      ? {}
      : {
          lastSave: {
            at: lastBackup.at,
            fingerprint: lastBackup.fingerprint,
            fileId,
          },
        }),
  }));
};
