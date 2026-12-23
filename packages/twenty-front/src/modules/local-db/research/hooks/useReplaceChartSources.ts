import { useCallback } from 'react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { describeSaveError } from '@/local-db/data-source/saveErrors';
import { announceRecordChanges } from '@/local-db/research/announceRecordChanges';
import {
  ChartChangedError,
  type ChartSourceChange,
  replaceChartSources,
} from '@/local-db/research/replaceChartSources';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

const UNDO_DURATION_IN_MS = 15_000;

// Stores the new drawings, says so, and offers the way back. Answers whether
// they were stored.
export const useReplaceChartSources = (onChanged: () => void) => {
  const { enqueueSuccessSnackBar, enqueueErrorSnackBar } = useSnackBar();

  return useCallback(
    async (changes: ChartSourceChange[], message: string): Promise<boolean> => {
      const store = async (
        next: ChartSourceChange[],
        fallback: string,
      ): Promise<boolean> => {
        try {
          const ids = await replaceChartSources(getBridgeDataSource().db, next);
          announceRecordChanges(
            ids.map((id) => ({ objectName: 'figure', id })),
          );
          onChanged();
          return true;
        } catch (error) {
          enqueueErrorSnackBar({
            message:
              error instanceof ChartChangedError
                ? error.message
                : describeSaveError(error, fallback),
          });
          return false;
        }
      };

      if (!(await store(changes, 'Could not change the charts'))) return false;
      enqueueSuccessSnackBar({
        message,
        options: {
          buttonLabel: 'Undo',
          buttonOnClick: () =>
            void store(
              changes.map(({ id, before, after }) => ({
                id,
                before: after,
                after: before,
              })),
              'Could not bring the earlier look back',
            ),
          duration: UNDO_DURATION_IN_MS,
        },
      });
      return true;
    },
    [enqueueErrorSnackBar, enqueueSuccessSnackBar, onChanged],
  );
};
