import { styled } from '@linaria/react';
import { type ChangeEvent, useRef } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { ImportReview } from '@/local-db/research/workspace-backup/components/ImportReview';
import { type useWorkspaceImport } from '@/local-db/research/workspace-backup/hooks/useWorkspaceImport';
import { canUseFolders } from '@/local-db/research/workspace-backup/utils/backupFolderAccess';
import { getWorkspaceStores } from '@/local-db/research/workspace-archive/workspaceBackup';

type WorkspaceImportCardProps = {
  isBusy: boolean;
  folderHandle: FileSystemDirectoryHandle | null;
  workspaceImport: ReturnType<typeof useWorkspaceImport>;
};

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledStatus = styled.div`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};
  overflow-wrap: anywhere;
`;

const StyledError = styled.div`
  color: ${themeCssVariables.font.color.danger};
  font-size: ${themeCssVariables.font.size.sm};
  overflow-wrap: anywhere;
`;

export const WorkspaceImportCard = ({
  isBusy,
  folderHandle,
  workspaceImport: {
    state,
    readFile,
    readFolder,
    readAnotherFolder,
    runImport,
    cancel,
  },
}: WorkspaceImportCardProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Cleared, so that choosing the same file again counts as a change.
    event.target.value = '';
    if (file !== undefined) void readFile(file);
  };

  const isReviewing = state.status === 'REVIEW' || state.status === 'IMPORTING';

  return (
    <StyledExportCard aria-labelledby="workspace-import-title">
      <StyledExportCardHeader>
        <StyledExportCardTitle id="workspace-import-title">
          Import workspace
        </StyledExportCardTitle>
        <StyledExportCardDescription>
          Brings an exported workspace back, or merges it into this one. What is
          only in one of them stays, and you choose where both changed.
        </StyledExportCardDescription>
      </StyledExportCardHeader>
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip,application/zip"
        aria-label="Workspace ZIP"
        hidden
        onChange={handleFileChange}
      />
      {isReviewing ? (
        <>
          <StyledStatus>From “{state.sourceName}”</StyledStatus>
          <ImportReview
            stores={getWorkspaceStores()}
            review={state.review}
            isImporting={state.status === 'IMPORTING'}
            error={state.error}
            savePointCount={state.review.incoming.history.savePoints.length}
            importLabel="Import"
            cancelLabel="Cancel"
            onCancel={cancel}
            onImport={(choices) => void runImport(choices)}
          />
        </>
      ) : (
        <>
          {state.status === 'FETCHING' || state.status === 'READING' ? (
            <StyledStatus role="status">
              {state.status === 'FETCHING'
                ? 'Fetching the backup'
                : 'Checking every file'}
              : {state.percent}%
            </StyledStatus>
          ) : state.error !== null ? (
            <StyledError role="alert">{state.error}</StyledError>
          ) : null}
          <StyledActions>
            <Button
              title="Import workspace…"
              variant="secondary"
              size="medium"
              disabled={isBusy}
              onClick={() => fileInputRef.current?.click()}
            />
            {canUseFolders() ? (
              <Button
                title={
                  folderHandle === null
                    ? 'Import from a folder…'
                    : `Import from “${folderHandle.name}”`
                }
                variant="tertiary"
                size="medium"
                disabled={isBusy}
                onClick={() =>
                  void (folderHandle === null
                    ? readAnotherFolder()
                    : readFolder(folderHandle))
                }
              />
            ) : null}
          </StyledActions>
        </>
      )}
    </StyledExportCard>
  );
};
