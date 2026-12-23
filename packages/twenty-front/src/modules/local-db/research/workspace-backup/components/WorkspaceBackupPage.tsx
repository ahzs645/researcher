import { styled } from '@linaria/react';
import { H1Title } from 'twenty-ui/display';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { WorkspaceExportCard } from '@/local-db/research/workspace-backup/components/WorkspaceExportCard';
import { WorkspaceImportCard } from '@/local-db/research/workspace-backup/components/WorkspaceImportCard';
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
  useImportNotice();
  const isBusy =
    workspaceExport.activeExport !== null ||
    workspaceImport.state.status !== 'IDLE';

  return (
    <>
      <StyledIntro>
        Your papers are kept in this browser and nowhere else. Export them to
        keep a copy or to carry on in another browser.
      </StyledIntro>
      <WorkspaceExportCard
        status={status}
        isBusy={isBusy}
        workspaceExport={workspaceExport}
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
  <StyledPage>
    <StyledContent>
      <H1Title title="Workspace backup" />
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
);
