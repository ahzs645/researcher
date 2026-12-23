import { type DataSourceRecord } from 'twenty-shared/data-source';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { describeSaveError } from '@/local-db/data-source/saveErrors';
import { announceRecordChanges } from '@/local-db/research/announceRecordChanges';
import { useAutomaticSavePoint } from '@/local-db/research/components/composer/history/useAutomaticSavePoint';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { isResearchHistoryAvailable } from '@/local-db/research/history/researchHistoryWorkspace';
import { type SeriesLink } from '@/local-db/research/linked-data/chartLinkTypes';
import { loadLinkedDataTools } from '@/local-db/research/linked-data/chartTools';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import {
  type PaperTextFieldName,
  readStoredPaperData,
  storeNamedValue,
  updatePaperField,
} from '@/local-db/research/linked-data/paperDataStore';
import { type NamedValue } from '@/local-db/research/linked-data/namedValueTypes';
import {
  type DataChange,
  type DataChangeResult,
  planDataChange,
} from '@/local-db/research/linked-data/planDataChange';
import {
  applyRecordChanges,
  type PlannedRecordChange,
  undoRecordChanges,
} from '@/local-db/research/linked-data/recordChanges';
import { PaperChangedError } from '@/local-db/research/replaceCombinedFigures';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

const UNDO_DURATION_IN_MS = 15_000;

export const describeDataError = (error: unknown, fallback: string): string =>
  error instanceof PaperChangedError
    ? error.message
    : describeSaveError(error, fallback);

// Everything that writes to the numbers, links and data of the open paper.
export const usePaperDataChange = () => {
  const { manuscriptId, setLastChange } = usePaperData();
  const { flushPendingEdits } = useManuscriptSaveStatus();
  const { addAutomaticSavePoint, readPaperForHistory } =
    useAutomaticSavePoint();
  const { enqueueErrorSnackBar, enqueueSuccessSnackBar } = useSnackBar();
  const isAvailable = manuscriptId !== '' && isResearchHistoryAvailable();

  // Text and charts still held by an open form are part of the paper.
  const readPaper = async (otherDatasetIds: string[] = []) => {
    await flushPendingEdits();
    return readStoredPaperData(
      getBridgeDataSource().db,
      manuscriptId,
      otherDatasetIds,
    );
  };

  const planChange = async (change: DataChange): Promise<DataChangeResult> => {
    const [{ manuscript, figures, datasets }, tools] = await Promise.all([
      readPaper(
        change.kind === 'REPLACE'
          ? [change.datasetId]
          : change.kind === 'LINK'
            ? change.links.map(({ datasetId }) => datasetId)
            : [],
      ),
      loadLinkedDataTools(),
    ]);
    return planDataChange({ manuscript, figures, datasets, change, tools });
  };

  // The links a chart is to have, all of them. Whatever its editor still held
  // is saved first and drawn from.
  const planLinks = async (
    figureId: string,
    links: SeriesLink[],
  ): Promise<DataChangeResult> => {
    const { figures } = await readPaper();
    const figure = figures.find(({ id }) => id === figureId);
    return figure === undefined
      ? { status: 'REFUSED', problems: ['This chart was deleted.'] }
      : planChange({
          kind: 'LINK',
          figureId,
          source: figure.diagramSource ?? '',
          links,
        });
  };

  const undo = async (changed: Parameters<typeof undoRecordChanges>[1]) => {
    try {
      await flushPendingEdits();
      await undoRecordChanges(getBridgeDataSource().db, changed);
      announceRecordChanges(
        changed.map(({ objectName, after }) => ({ objectName, id: after.id })),
      );
      setLastChange(null);
      enqueueSuccessSnackBar({ message: 'Put back as it was' });
    } catch (error) {
      enqueueErrorSnackBar({
        message: describeDataError(error, 'Could not undo the change'),
      });
    }
  };

  // Answers whether it was written.
  const applyChange = async (
    records: PlannedRecordChange[],
    summary: string,
  ): Promise<boolean> => {
    try {
      const savePoint = await addAutomaticSavePoint(
        manuscriptId,
        await readPaperForHistory(manuscriptId),
        'BEFORE_DATA_CHANGE',
        `Before: ${summary}`,
      );
      // Its own message says why.
      if (savePoint === null) {
        enqueueErrorSnackBar({
          message: 'Nothing was changed, because no save point could be made.',
        });
        return false;
      }
      const changed = await applyRecordChanges(
        getBridgeDataSource().db,
        records,
      );
      announceRecordChanges(
        changed.map(({ objectName, after }) => ({ objectName, id: after.id })),
      );
      setLastChange({ summary, changed });
      enqueueSuccessSnackBar({
        message: `${summary}. The version before it is in History.`,
        options: {
          buttonLabel: 'Undo',
          buttonOnClick: () => void undo(changed),
          duration: UNDO_DURATION_IN_MS,
        },
      });
      return true;
    } catch (error) {
      enqueueErrorSnackBar({
        message: describeDataError(error, 'Nothing was changed'),
      });
      return false;
    }
  };

  const updateField = async (
    fieldName: PaperTextFieldName,
    update: (stored: string) => string,
  ): Promise<boolean> => {
    try {
      await updatePaperField(
        getBridgeDataSource().db,
        manuscriptId,
        fieldName,
        update,
      );
      announceRecordChanges([{ objectName: 'manuscript', id: manuscriptId }]);
      return true;
    } catch (error) {
      enqueueErrorSnackBar({
        message: describeDataError(error, 'Could not save this'),
      });
      return false;
    }
  };

  const saveNumber = async (
    value: NamedValue,
    previousName: string | undefined,
  ): Promise<boolean> => {
    try {
      await flushPendingEdits();
      announceRecordChanges(
        await storeNamedValue(
          getBridgeDataSource().db,
          manuscriptId,
          value,
          previousName,
        ),
      );
      return true;
    } catch (error) {
      enqueueErrorSnackBar({
        message: describeDataError(error, 'Could not save this number'),
      });
      return false;
    }
  };

  const readDataset = async (
    datasetId: string,
  ): Promise<DataSourceRecord | undefined> =>
    getBridgeDataSource().db.table('dataset').get(datasetId);

  return {
    // Papers kept on a server have no history to go back to, so nothing here
    // writes to them.
    isAvailable,
    readPaper,
    planChange,
    planLinks,
    applyChange,
    undo,
    updateField,
    saveNumber,
    readDataset,
  };
};
