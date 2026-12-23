import { styled } from '@linaria/react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { type useWorkspaceExport } from '@/local-db/research/workspace-backup/hooks/useWorkspaceExport';
import { canUseFolders } from '@/local-db/research/workspace-backup/utils/backupFolderAccess';
import { formatBackupTime } from '@/local-db/research/workspace-backup/utils/describeImport';
import { type BackupStatus } from '@/local-db/research/workspace-archive/workspaceBackup';
import { type LastBackup } from '@/local-db/research/workspace-archive/workspaceBackupStore';

type WorkspaceExportCardProps = {
  status: BackupStatus | null;
  isBusy: boolean;
  workspaceExport: ReturnType<typeof useWorkspaceExport>;
};

const StyledStatus = styled.div`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.sm};
`;

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const describePlace = ({ folderName, cloudName }: LastBackup): string =>
  cloudName !== undefined
    ? `, in ${cloudName}`
    : folderName !== undefined
      ? `, in “${folderName}”`
      : '';

const describeStatus = ({ lastBackup, hasChanges }: BackupStatus): string =>
  lastBackup === undefined
    ? 'This workspace has not been backed up yet.'
    : [
        `Last backup: ${formatBackupTime(lastBackup.at)}${describePlace(lastBackup)}.`,
        hasChanges ? 'There are changes since then.' : 'Nothing changed since.',
      ].join(' ');

export const WorkspaceExportCard = ({
  status,
  isBusy,
  workspaceExport: {
    activeExport,
    folderHandle,
    exportToFile,
    saveToFolder,
    saveToAnotherFolder,
  },
}: WorkspaceExportCardProps) => (
  <StyledExportCard aria-labelledby="workspace-export-title">
    <StyledExportCardHeader>
      <StyledExportCardTitle id="workspace-export-title">
        Export workspace
      </StyledExportCardTitle>
      <StyledExportCardDescription>
        One ZIP with every paper, figure, reference, project, data set, journal
        format, chart style and grant, comments and Word reviews, submissions,
        and every save point. Sign-in details and access tokens are left out.
        Unpacked, it also works as a Git repository.
      </StyledExportCardDescription>
      <StyledExportCardDescription>
        It always holds what reviewers wrote and your replies. Those are
        confidential, so keep the ZIP or the folder to yourself. To send a paper
        to someone, export that paper’s own ZIP, which leaves them out.
      </StyledExportCardDescription>
    </StyledExportCardHeader>
    <StyledStatus role="status">
      {status === null
        ? 'Looking for the last backup…'
        : describeStatus(status)}
    </StyledStatus>
    <StyledActions>
      <Button
        title={activeExport === 'FILE' ? 'Exporting…' : 'Export workspace'}
        variant="primary"
        accent="blue"
        size="medium"
        disabled={isBusy}
        onClick={() => void exportToFile()}
      />
      {canUseFolders() ? (
        <>
          {folderHandle !== null ? (
            <Button
              title={
                activeExport === 'FOLDER'
                  ? 'Saving…'
                  : `Save to “${folderHandle.name}”`
              }
              variant="secondary"
              size="medium"
              disabled={isBusy}
              onClick={() => void saveToFolder(folderHandle)}
            />
          ) : null}
          <Button
            title={
              folderHandle !== null
                ? 'Another folder…'
                : activeExport === 'FOLDER'
                  ? 'Saving…'
                  : 'Save to a folder…'
            }
            variant={folderHandle !== null ? 'tertiary' : 'secondary'}
            size="medium"
            disabled={isBusy}
            onClick={() => void saveToAnotherFolder()}
          />
        </>
      ) : null}
    </StyledActions>
  </StyledExportCard>
);
