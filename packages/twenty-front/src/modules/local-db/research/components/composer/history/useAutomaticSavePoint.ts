import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { describeHistoryError } from '@/local-db/research/history/researchHistoryErrors';
import {
  PAPER_PART_OBJECT_NAMES,
  type PaperRecords,
} from '@/local-db/research/history/researchHistoryPaperRecords';
import { type CreateSavePointResult } from '@/local-db/research/history/researchHistorySavePoints';
import { type SavePointKind } from '@/local-db/research/history/researchHistoryTypes';
import {
  getWorkspaceHistoryStore,
  isResearchHistoryAvailable,
  readCurrentPaper,
  recordSavePoint,
} from '@/local-db/research/history/researchHistoryWorkspace';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

const isEmptyShell = async (
  manuscriptId: string,
  paperRecords: PaperRecords,
): Promise<boolean> =>
  PAPER_PART_OBJECT_NAMES.every(
    (objectName) => (paperRecords[objectName] ?? []).length === 0,
  ) && (await getWorkspaceHistoryStore().getHead(manuscriptId)) === undefined;

// Save points the app adds around an import or an export. Failing to add one
// never stops the author's own action, but they are always told.
export const useAutomaticSavePoint = () => {
  const { flushPendingEdits } = useManuscriptSaveStatus();
  const { enqueueWarningSnackBar } = useSnackBar();

  const warn = (error: unknown) =>
    enqueueWarningSnackBar({
      message: `No save point was added to History. ${describeHistoryError(error)}`,
    });

  // The paper as stored now, everything typed included. Null when it could not
  // be read, or when this app keeps no history.
  const readPaperForHistory = async (
    manuscriptId: string,
  ): Promise<PaperRecords | null> => {
    if (!isResearchHistoryAvailable()) return null;
    try {
      await flushPendingEdits();
      return await readCurrentPaper(manuscriptId);
    } catch (error) {
      warn(error);
      return null;
    }
  };

  const addAutomaticSavePoint = async (
    manuscriptId: string,
    paperRecords: PaperRecords | null,
    kind: Exclude<SavePointKind, 'MANUAL'>,
    message: string,
  ): Promise<CreateSavePointResult | null> => {
    if (paperRecords === null) return null;
    try {
      // A new paper made to import into has no earlier version worth keeping.
      if (
        kind === 'BEFORE_IMPORT' &&
        (await isEmptyShell(manuscriptId, paperRecords))
      ) {
        return null;
      }
      return await recordSavePoint({
        manuscriptId,
        kind,
        message,
        paperRecords,
      });
    } catch (error) {
      warn(error);
      return null;
    }
  };

  return { addAutomaticSavePoint, readPaperForHistory };
};
