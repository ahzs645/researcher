import { useCallback } from 'react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { announceWorkspaceChange } from '@/local-db/data-source/workspaceChanges';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

const UNDO_DURATION_IN_MS = 15_000;

// Deleting only marks a record as deleted, so it can be brought back whole.
export const useDeletedSnackBar = () => {
  const { enqueueErrorSnackBar, enqueueSuccessSnackBar } = useSnackBar();

  return useCallback(
    (objectName: string, recordIds: string[], message: string) => {
      const restore = async () => {
        const dataSource = getBridgeDataSource();
        try {
          await dataSource.restoreMany(
            objectName,
            {
              filter: { id: { in: recordIds }, deletedAt: { is: 'NOT_NULL' } },
            },
            {},
          );
          announceWorkspaceChange(
            { databaseName: dataSource.db.name, objectName, recordIds },
            { isUnknownHere: true },
          );
        } catch {
          enqueueErrorSnackBar({ message: 'Could not bring it back' });
        }
      };
      enqueueSuccessSnackBar({
        message,
        options: {
          buttonLabel: 'Undo',
          buttonOnClick: () => void restore(),
          duration: UNDO_DURATION_IN_MS,
        },
      });
    },
    [enqueueErrorSnackBar, enqueueSuccessSnackBar],
  );
};
