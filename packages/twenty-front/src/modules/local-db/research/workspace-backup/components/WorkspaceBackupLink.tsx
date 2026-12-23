import { useEffect } from 'react';
import {
  IconAlertTriangle,
  IconArchive,
  IconBrandGoogle,
} from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';

import { RESEARCH_BACKUP_PATH } from '@/local-db/research/researchMetadataBuilder';
import { useGoogleDriveBackup } from '@/local-db/research/workspace-backup/hooks/useGoogleDriveBackup';
import {
  isWorkspaceBackupAvailable,
  useWorkspaceBackupStatus,
} from '@/local-db/research/workspace-backup/hooks/useWorkspaceBackupStatus';

// The way to the backup page, which says so when there is something to back up.
export const WorkspaceBackupLink = () => {
  const { status, needsBackup, refresh } = useWorkspaceBackupStatus();
  const { cloudBackup, snapshot } = useGoogleDriveBackup();
  const savedAt = snapshot.settings?.lastSave?.at;

  // It saves by itself while the author is on another page.
  useEffect(() => {
    if (savedAt !== undefined) void refresh();
  }, [savedAt, refresh]);

  if (!isWorkspaceBackupAvailable()) return null;

  // Saving by itself has stopped and needs the author. The window opens only
  // when they press the button.
  if (snapshot.settings?.autoSave.isOn === true && needsBackup) {
    if (snapshot.activity !== null) {
      return (
        <Button
          title="Saving to Google Drive…"
          Icon={IconBrandGoogle}
          variant="tertiary"
          size="small"
          to={RESEARCH_BACKUP_PATH}
        />
      );
    }
    const hasProblem =
      snapshot.unseen.length > 0 ||
      (snapshot.error !== null && snapshot.error.code !== 'SIGN_IN_NEEDED');
    if (hasProblem) {
      return (
        <Button
          title="Not saved to Google Drive"
          Icon={IconAlertTriangle}
          variant="tertiary"
          size="small"
          to={RESEARCH_BACKUP_PATH}
        />
      );
    }
    if (!snapshot.isConnected) {
      return (
        <Button
          title="Continue saving to Google Drive"
          Icon={IconBrandGoogle}
          variant="secondary"
          size="medium"
          onClick={() => void cloudBackup.connect({ savesNext: true })}
        />
      );
    }
  }

  const since =
    status?.lastBackup === undefined
      ? undefined
      : new Date(status.lastBackup.at).toLocaleDateString(undefined, {
          day: 'numeric',
          month: 'short',
        });
  return (
    <Button
      title={
        !needsBackup
          ? 'Workspace backup'
          : since === undefined
            ? 'Not backed up yet'
            : `Changes since ${since} not backed up`
      }
      Icon={IconArchive}
      variant="tertiary"
      size="small"
      to={RESEARCH_BACKUP_PATH}
    />
  );
};
