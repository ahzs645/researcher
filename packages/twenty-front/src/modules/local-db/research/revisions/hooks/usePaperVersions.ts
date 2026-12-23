import { useCallback, useEffect, useState } from 'react';

import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { ResearchHistoryError } from '@/local-db/research/history/researchHistoryErrors';
import { type PaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import { loadSavePointRecords } from '@/local-db/research/history/researchHistorySavePoints';
import { type SavePoint } from '@/local-db/research/history/researchHistoryTypes';
import {
  getWorkspaceHistoryStore,
  isResearchHistoryAvailable,
  readCurrentPaper,
} from '@/local-db/research/history/researchHistoryWorkspace';

export const CURRENT_VERSION = 'NOW';

// The versions of a paper that can be compared: each save point, and the paper
// as it is now, with everything typed.
export const usePaperVersions = (manuscriptId: string) => {
  const { flushPendingEdits } = useManuscriptSaveStatus();
  const [savePoints, setSavePoints] = useState<SavePoint[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  const reload = useCallback(async () => {
    if (isResearchHistoryAvailable()) {
      setSavePoints(
        await getWorkspaceHistoryStore().listSavePoints(manuscriptId),
      );
    }
    setIsLoaded(true);
  }, [manuscriptId]);

  useEffect(() => {
    reload().catch(() => setIsLoaded(true));
  }, [reload]);

  const loadVersion = async (versionId: string): Promise<PaperRecords> => {
    if (versionId === CURRENT_VERSION) {
      await flushPendingEdits();
      return readCurrentPaper(manuscriptId);
    }
    const store = getWorkspaceHistoryStore();
    const savePoint = await store.getSavePoint(versionId);
    if (savePoint === undefined) {
      throw new ResearchHistoryError(
        'NOT_FOUND',
        'This version is not in the history of this browser.',
      );
    }
    return loadSavePointRecords(store, savePoint);
  };

  return { savePoints, isLoaded, reload, loadVersion };
};

export type PaperVersions = ReturnType<typeof usePaperVersions>;
