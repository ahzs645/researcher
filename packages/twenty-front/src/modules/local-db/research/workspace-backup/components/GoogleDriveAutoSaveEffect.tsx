import { useEffect } from 'react';

import {
  getGoogleDriveBackup,
  isCloudBackupAvailable,
} from '@/local-db/research/workspace-backup/utils/googleDriveBackup';

const CHECK_INTERVAL = 30_000;

// Looks every so often whether a save is due, on every page of the app. It
// loads nothing from Google and opens no window.
export const GoogleDriveAutoSaveEffect = () => {
  useEffect(() => {
    if (!isCloudBackupAvailable()) return;
    const check = () =>
      void getGoogleDriveBackup()
        .checkAutoSave()
        // The next look comes soon, and saving reports its own failures.
        .catch(() => undefined);
    check();
    const interval = window.setInterval(check, CHECK_INTERVAL);
    window.addEventListener('online', check);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('online', check);
    };
  }, []);

  return null;
};
