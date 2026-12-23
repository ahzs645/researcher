import { IconArchive } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';

import { RESEARCH_BACKUP_PATH } from '@/local-db/research/researchMetadataBuilder';
import {
  isWorkspaceBackupAvailable,
  useWorkspaceBackupStatus,
} from '@/local-db/research/workspace-backup/hooks/useWorkspaceBackupStatus';

// The way to the backup page, which says so when there is something to back up.
export const WorkspaceBackupLink = () => {
  const { status, needsBackup } = useWorkspaceBackupStatus();
  if (!isWorkspaceBackupAvailable()) return null;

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
