import { useEffect, useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';

import {
  SaveConflictDialog,
  type SaveConflictAnswer,
} from '@/local-db/data-source/components/SaveConflictDialog';
import {
  getBridgeDataSource,
  isBridgeDemoOpen,
} from '@/local-db/data-source/buildBridgeDataSource';
import { keepOtherSectionVersion } from '@/local-db/data-source/keepOtherSectionVersion';
import { subscribeToSaveActivity } from '@/local-db/data-source/saveActivity';
import {
  setSaveConflictResolver,
  type SaveConflict,
  type SaveConflictChoice,
} from '@/local-db/data-source/saveConflicts';
import { describeSaveError } from '@/local-db/data-source/saveErrors';
import {
  formatFreeSpace,
  isStorageLow,
  readStorageProtection,
  requestPersistentStorage,
} from '@/local-db/data-source/storageProtection';
import { subscribeToWorkspaceChanges } from '@/local-db/data-source/workspaceChanges';
import { announceWorkspaceRefresh } from '@/local-db/data-source/workspaceRefresh';
import { useApolloCoreClient } from '@/object-metadata/hooks/useApolloCoreClient';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

const REFRESH_DELAY_IN_MS = 300;

type WaitingConflict = {
  conflict: SaveConflict;
  answer: (choice: SaveConflictChoice) => void;
};

// Watches over what is saved anywhere in the app: asks about versions from two
// tabs, shows what other tabs changed, and speaks up when storage runs out.
export const WorkspaceSaveGuard = () => {
  const apolloCoreClient = useApolloCoreClient();
  const { enqueueErrorSnackBar, enqueueInfoSnackBar, enqueueWarningSnackBar } =
    useSnackBar();
  const [waitingConflicts, setWaitingConflicts] = useState<WaitingConflict[]>(
    [],
  );
  const [changedIds] = useState(() => new Set<string>());

  useEffect(() => {
    setSaveConflictResolver(
      (conflict) =>
        new Promise((resolve) => {
          setWaitingConflicts((current) => [
            ...current,
            { conflict, answer: resolve },
          ]);
        }),
    );
    return () => setSaveConflictResolver(null);
  }, []);

  const refresh = useDebouncedCallback(async () => {
    // A tab nobody looks at catches up when it is opened again.
    if (document.visibilityState === 'hidden' || changedIds.size === 0) return;
    const refreshedIds = new Set(changedIds);
    changedIds.clear();
    try {
      await apolloCoreClient.refetchQueries({ include: 'active' });
    } finally {
      announceWorkspaceRefresh(refreshedIds);
    }
  }, REFRESH_DELAY_IN_MS);

  useEffect(() => {
    const unsubscribe = subscribeToWorkspaceChanges(
      getBridgeDataSource().db.name,
      ({ recordIds }) => {
        for (const id of recordIds) changedIds.add(id);
        void refresh();
      },
    );
    const refreshWhenShown = () => void refresh();
    document.addEventListener('visibilitychange', refreshWhenShown);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', refreshWhenShown);
    };
  }, [changedIds, refresh]);

  useEffect(() => {
    let hasAskedForStorage = false;
    // The first save is when there is something worth keeping, and when a
    // question from the browser makes sense to the person who gets it.
    const protectStorage = async () => {
      hasAskedForStorage = true;
      if (!isBridgeDemoOpen()) await requestPersistentStorage();
      const protection = await readStorageProtection();
      if (isStorageLow(protection)) {
        enqueueWarningSnackBar({
          message: `Researcher has only ${formatFreeSpace(protection.freeBytes ?? 0)} of storage left in this browser. Free some disk space, and download a copy of your papers.`,
          options: { dedupeKey: 'storage-low', duration: 20_000 },
        });
      }
    };
    return subscribeToSaveActivity((event) => {
      if (event.kind === 'SAVED' && !hasAskedForStorage) void protectStorage();
      if (event.kind !== 'FAILED') return;
      const message = describeSaveError(event.error, '');
      if (message.length > 0) {
        enqueueErrorSnackBar({
          message,
          options: { dedupeKey: message, duration: 20_000 },
        });
      }
    });
  }, [enqueueErrorSnackBar, enqueueWarningSnackBar]);

  const waiting = waitingConflicts[0];
  if (waiting === undefined) return null;

  const answerConflict = async (answer: SaveConflictAnswer) => {
    if (answer === 'BOTH') {
      try {
        const name = await keepOtherSectionVersion(
          getBridgeDataSource(),
          waiting.conflict,
        );
        changedIds.add(waiting.conflict.record.id);
        void refresh();
        enqueueInfoSnackBar({
          message: `The other tab’s text is now in “${name}”, which is left out of exports.`,
        });
      } catch {
        enqueueErrorSnackBar({
          message:
            'Could not keep the other version as a section, so nothing was changed yet.',
        });
        return;
      }
    }
    setWaitingConflicts((current) => current.slice(1));
    waiting.answer(answer === 'THEIRS' ? 'THEIRS' : 'MINE');
  };

  return (
    <SaveConflictDialog
      conflict={waiting.conflict}
      onAnswer={(answer) => void answerConflict(answer)}
    />
  );
};
