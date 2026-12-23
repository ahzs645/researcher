import { styled } from '@linaria/react';
import { useState } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { formatFileSize } from '@/file/utils/formatFileSize';
import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { ManuscriptHistoryComparison } from '@/local-db/research/components/composer/history/ManuscriptHistoryComparison';
import { ManuscriptHistoryList } from '@/local-db/research/components/composer/history/ManuscriptHistoryList';
import { ManuscriptHistorySaveCard } from '@/local-db/research/components/composer/history/ManuscriptHistorySaveCard';
import { ManuscriptHistoryStorageCard } from '@/local-db/research/components/composer/history/ManuscriptHistoryStorageCard';
import {
  describeSavePoint,
  referToSavePoint,
} from '@/local-db/research/components/composer/history/manuscriptHistoryLabels';
import { useManuscriptHistory } from '@/local-db/research/components/composer/history/useManuscriptHistory';
import { describeHistoryError } from '@/local-db/research/history/researchHistoryErrors';
import { type RestoreScope } from '@/local-db/research/history/researchHistoryRestore';
import { listRemovableSavePoints } from '@/local-db/research/history/researchHistorySummary';
import { type SavePoint } from '@/local-db/research/history/researchHistoryTypes';
import {
  getWorkspaceHistoryStore,
  isResearchHistoryAvailable,
} from '@/local-db/research/history/researchHistoryWorkspace';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

type AvailableHistoryProps = {
  manuscriptId: string;
  // Resolves once the page shows the restored records.
  onRestored: () => Promise<void>;
  // True from the first write until the page is reloaded. No editor may open in
  // between: it would start from the old text and could save it again.
  onRestoringChange: (isRestoring: boolean) => void;
};

type ManuscriptHistoryTabProps = AvailableHistoryProps;

const StyledStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
  min-width: 0;
`;

const StyledMessage = styled.p`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};
  margin: 0;
`;

const AvailableHistory = ({
  manuscriptId,
  onRestored,
  onRestoringChange,
}: AvailableHistoryProps) => {
  const {
    enqueueErrorSnackBar,
    enqueueInfoSnackBar,
    enqueueSuccessSnackBar,
    enqueueWarningSnackBar,
  } = useSnackBar();
  const { enqueueDialog } = useDialogManager();
  const {
    state,
    activeAction,
    paperVersion,
    addSavePoint,
    restore,
    removeSavePoints,
  } = useManuscriptHistory(manuscriptId);
  const [comparedId, setComparedId] = useState<string | null>(null);
  const isBusy = activeAction !== null;

  if (state.status === 'LOADING') {
    return <StyledMessage role="status">Opening the history…</StyledMessage>;
  }
  if (state.status === 'FAILED') {
    return (
      <StyledMessage role="alert">
        The history of this paper could not be opened.{' '}
        {describeHistoryError(state.error)}
      </StyledMessage>
    );
  }
  const { history } = state;
  const { savePoints, headId } = history;
  const removable = listRemovableSavePoints(savePoints, headId);
  const showError = (error: unknown) =>
    enqueueErrorSnackBar({ message: describeHistoryError(error) });

  const save = async (message: string): Promise<boolean> => {
    try {
      const { status, savePoint } = await addSavePoint(message);
      if (status === 'UNCHANGED') {
        enqueueInfoSnackBar({
          message: `Nothing changed since ${describeSavePoint(savePoint)}, so no new save point was added.`,
        });
        return false;
      }
      enqueueSuccessSnackBar({ message: 'Version saved in History' });
      return true;
    } catch (error) {
      showError(error);
      return false;
    }
  };

  const runRestore = async (
    savePoint: SavePoint,
    scope: RestoreScope,
    partTitle: string | null,
  ) => {
    const what = partTitle === null ? 'the paper' : `“${partTitle}”`;
    onRestoringChange(true);
    try {
      const result = await restore(savePoint, scope, {
        beforeMessage: `Before restoring ${what} from ${referToSavePoint(savePoint)}`,
        afterMessage: `Restored ${what} from ${referToSavePoint(savePoint)}`,
      });
      if (result.differingDatasets.length > 0) {
        enqueueInfoSnackBar({
          message: `${result.differingDatasets.join(', ')} now holds other data. Other papers may use them, so they were left as they are. Compare the versions to bring them back.`,
        });
      }
      if (result.status === 'UNCHANGED') {
        enqueueInfoSnackBar({
          message: 'Nothing to restore: the paper already matches.',
        });
        return;
      }
      try {
        await onRestored();
      } catch {
        enqueueWarningSnackBar({
          message:
            'The restore worked, but this page still shows the old version. Reload it before you edit.',
        });
        return;
      }
      if (result.afterError !== undefined) {
        enqueueWarningSnackBar({
          message: `Restored, but the restored version could not be added to History. ${describeHistoryError(result.afterError)}`,
        });
      } else {
        enqueueSuccessSnackBar({
          message: `Restored ${what}. The version before it is in History.`,
        });
      }
      if (result.journalTemplateDiffers) {
        enqueueInfoSnackBar({
          message:
            'The journal format was edited since then. Other papers may use it, so it was left as it is now.',
        });
      }
    } catch (error) {
      showError(error);
    } finally {
      onRestoringChange(false);
    }
  };

  const confirmRestore = (
    savePoint: SavePoint,
    scope: RestoreScope,
    partTitle: string | null,
  ) =>
    enqueueDialog({
      title:
        partTitle === null ? 'Restore the whole paper?' : 'Restore this part?',
      message: `${
        partTitle === null
          ? `The paper goes back to ${describeSavePoint(savePoint)}. Sections, figures and references added since then leave the paper.`
          : `“${partTitle}” goes back to ${describeSavePoint(savePoint)}. The rest of the paper stays as it is.${
              scope.kind === 'RECORD' && scope.objectName === 'dataset'
                ? ' Other papers that use these data are told their charts and numbers are out of date.'
                : ''
            }`
      } The paper as it is now is saved first, so you can undo this.`,
      buttons: [
        { title: 'Cancel' },
        {
          title: 'Restore',
          accent: 'blue',
          role: 'confirm',
          onClick: () => void runRestore(savePoint, scope, partTitle),
        },
      ],
    });

  const confirmRemoval = async () => {
    const ids = removable.map(({ id }) => id);
    try {
      const size = await getWorkspaceHistoryStore().measureRemoval(ids);
      enqueueDialog({
        title: 'Remove older automatic save points?',
        message: `This removes ${ids.length} automatic save point${ids.length === 1 ? '' : 's'} for good and frees about ${formatFileSize(size)}. Everything you saved yourself and the ten most recent automatic ones stay.`,
        buttons: [
          { title: 'Cancel' },
          {
            title: 'Remove',
            accent: 'danger',
            role: 'confirm',
            onClick: () =>
              void removeSavePoints(ids)
                .then(() =>
                  enqueueSuccessSnackBar({
                    message: 'Removed older automatic save points',
                  }),
                )
                .catch(showError),
          },
        ],
      });
    } catch (error) {
      showError(error);
    }
  };

  if (comparedId !== null) {
    return (
      <ManuscriptHistoryComparison
        manuscriptId={manuscriptId}
        savePoints={savePoints}
        initialBeforeId={comparedId}
        paperVersion={paperVersion}
        isBusy={isBusy}
        onRestorePaper={(savePoint) =>
          confirmRestore(savePoint, { kind: 'PAPER' }, null)
        }
        onRestoreRecord={(savePoint, { objectName, recordId, title }) =>
          confirmRestore(
            savePoint,
            { kind: 'RECORD', objectName, recordId },
            objectName === 'manuscript' ? 'Paper details' : title,
          )
        }
        onClose={() => setComparedId(null)}
      />
    );
  }

  return (
    <StyledStack>
      <ManuscriptHistorySaveCard
        isBusy={isBusy}
        isSaving={activeAction === 'SAVING'}
        onSave={save}
      />
      <ManuscriptHistoryList
        savePoints={savePoints}
        isBusy={isBusy}
        onCompare={({ id }) => setComparedId(id)}
        onRestore={(savePoint) =>
          confirmRestore(savePoint, { kind: 'PAPER' }, null)
        }
      />
      <ManuscriptHistoryStorageCard
        history={history}
        removableCount={removable.length}
        isBusy={isBusy}
        onRemove={() => void confirmRemoval()}
      />
    </StyledStack>
  );
};

export const ManuscriptHistoryTab = ({
  manuscriptId,
  onRestored,
  onRestoringChange,
}: ManuscriptHistoryTabProps) =>
  isResearchHistoryAvailable() ? (
    <AvailableHistory
      key={manuscriptId}
      manuscriptId={manuscriptId}
      onRestored={onRestored}
      onRestoringChange={onRestoringChange}
    />
  ) : (
    <StyledExportCard>
      <StyledExportCardTitle>
        History is not available here
      </StyledExportCardTitle>
      <StyledExportCardDescription>
        Save points are made from papers kept in this browser, and this
        workspace keeps its papers on a server. Nothing is being saved to a
        history.
      </StyledExportCardDescription>
    </StyledExportCard>
  );
