import { useCallback, useEffect, useState } from 'react';

import { isBridgeDemoOpen } from '@/local-db/data-source/buildBridgeDataSource';
import {
  type BackupStatus,
  getWorkspaceStores,
  readBackupStatus,
} from '@/local-db/research/workspace-archive/workspaceBackup';
import { isTwentyDataBridgeMode } from '@/local-db/twenty-local/isLocalTwentyDataMode';

const CHECK_INTERVAL = 60_000;

// Backups are made of the records kept in this browser.
export const isWorkspaceBackupAvailable = (): boolean =>
  isTwentyDataBridgeMode();

export const useWorkspaceBackupStatus = () => {
  const [status, setStatus] = useState<BackupStatus | null>(null);

  const refresh = useCallback(async () => {
    if (!isWorkspaceBackupAvailable()) return;
    try {
      setStatus(await readBackupStatus(getWorkspaceStores()));
    } catch {
      // Only a reminder depends on this. The page itself reports real failures.
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const refreshNow = () => void refresh();
    const interval = window.setInterval(refreshNow, CHECK_INTERVAL);
    window.addEventListener('focus', refreshNow);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshNow);
    };
  }, [refresh]);

  return {
    status,
    refresh,
    // Samples in the demo are nobody's work to lose.
    needsBackup:
      status !== null &&
      status.hasPapers &&
      status.hasChanges &&
      !isBridgeDemoOpen(),
  };
};
