import { useSyncExternalStore } from 'react';

import { getGoogleDriveBackup } from '@/local-db/research/workspace-backup/utils/googleDriveBackup';

export const useGoogleDriveBackup = () => {
  const cloudBackup = getGoogleDriveBackup();
  const snapshot = useSyncExternalStore(
    cloudBackup.subscribe,
    cloudBackup.getSnapshot,
  );
  return { cloudBackup, snapshot };
};
