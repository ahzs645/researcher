import { isBridgeDemoOpen } from '@/local-db/data-source/buildBridgeDataSource';
import { getBridgeWorkspaceSetup } from '@/local-db/data-source/bridgeSystemStore';
import {
  type CloudBackup,
  createCloudBackup,
} from '@/local-db/research/workspace-archive/cloud/cloudBackup';
import { getBuiltInGoogleClientId } from '@/local-db/research/workspace-archive/cloud/google-drive/googleClientId';
import { createGoogleDriveBackupService } from '@/local-db/research/workspace-archive/cloud/google-drive/googleDriveBackupService';
import { getWorkspaceStores } from '@/local-db/research/workspace-archive/workspaceBackup';
import { isTwentyDataBridgeMode } from '@/local-db/twenty-local/isLocalTwentyDataMode';

let googleDriveBackup: CloudBackup | null = null;

// One for the whole tab: the permission and a running upload outlive the page
// that started them.
export const getGoogleDriveBackup = (): CloudBackup => {
  googleDriveBackup ??= createCloudBackup({
    service: createGoogleDriveBackupService(),
    getStores: getWorkspaceStores,
    getWorkspaceMode: async () =>
      (await getBridgeWorkspaceSetup())?.workspaceMode,
    getClientId: getBuiltInGoogleClientId,
  });
  return googleDriveBackup;
};

// Samples would only get in the way of the author's own backups.
export const isCloudBackupAvailable = (): boolean =>
  isTwentyDataBridgeMode() && !isBridgeDemoOpen();
