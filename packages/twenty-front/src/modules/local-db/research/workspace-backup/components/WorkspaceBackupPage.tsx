import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchDialogFocusEffect } from '@/local-db/research/components/interface/ResearchDialogFocusEffect';
import { ResearchPageHeader } from '@/local-db/research/components/interface/ResearchPageHeader';
import { ResearchSurface } from '@/local-db/research/components/interface/ResearchSurface';
import { GoogleDriveCard } from '@/local-db/research/workspace-backup/components/GoogleDriveCard';
import { WorkspaceExportCard } from '@/local-db/research/workspace-backup/components/WorkspaceExportCard';
import { WorkspaceImportCard } from '@/local-db/research/workspace-backup/components/WorkspaceImportCard';
import { useGoogleDriveBackup } from '@/local-db/research/workspace-backup/hooks/useGoogleDriveBackup';
import { useImportNotice } from '@/local-db/research/workspace-backup/hooks/useImportNotice';
import {
  isWorkspaceBackupAvailable,
  useWorkspaceBackupStatus,
} from '@/local-db/research/workspace-backup/hooks/useWorkspaceBackupStatus';
import { useWorkspaceExport } from '@/local-db/research/workspace-backup/hooks/useWorkspaceExport';
import { useWorkspaceImport } from '@/local-db/research/workspace-backup/hooks/useWorkspaceImport';

const StyledPage = styled.div`
  box-sizing: border-box;
  display: flex;
  height: 100%;
  justify-content: center;
  min-height: 0;
  overflow-y: auto;
  padding: ${themeCssVariables.spacing[6]};
  width: 100%;

  @media (max-width: 600px) {
    padding: ${themeCssVariables.spacing[3]};
  }
`;

const StyledContent = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
  height: max-content;
  max-width: 880px;
  min-width: 0;
  padding-bottom: ${themeCssVariables.spacing[6]};
  width: 100%;

  & h2 {
    margin-bottom: 0;
  }
`;

const StyledIntro = styled.div`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};
`;

const WorkspaceBackupContent = () => {
  const { status, refresh } = useWorkspaceBackupStatus();
  const workspaceExport = useWorkspaceExport(refresh);
  const workspaceImport = useWorkspaceImport();
  const { snapshot } = useGoogleDriveBackup();
  useImportNotice();
  const isBusy =
    workspaceExport.activeExport !== null ||
    snapshot.activity !== null ||
    workspaceImport.state.status !== 'IDLE';

  return (
    <>
      <StyledIntro>
        Your papers are kept in this browser and nowhere else until you save a
        copy: to a file, to a folder, or to your own Google Drive. The same copy
        lets you carry on in another browser.
      </StyledIntro>
      <WorkspaceExportCard
        status={status}
        isBusy={isBusy}
        workspaceExport={workspaceExport}
      />
      <GoogleDriveCard
        isBusy={isBusy}
        onOpen={(file) => void workspaceImport.readCloudBackup(file)}
        onSaved={refresh}
      />
      <WorkspaceImportCard
        isBusy={isBusy}
        folderHandle={workspaceExport.folderHandle}
        workspaceImport={workspaceImport}
      />
    </>
  );
};

export const WorkspaceBackupPage = () => (
  <ResearchSurface>
    <ResearchDialogFocusEffect />
    <StyledPage>
      <StyledContent>
        <ResearchPageHeader title="Workspace backup" />
        {isWorkspaceBackupAvailable() ? (
          <WorkspaceBackupContent />
        ) : (
          <StyledIntro>
            This workspace is kept on a server, which backs it up. There is
            nothing to export from this browser.
          </StyledIntro>
        )}
      </StyledContent>
    </StyledPage>
  </ResearchSurface>
);
