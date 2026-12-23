import { useEffect, useState } from 'react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import {
  comparePapers,
  type PaperComparison,
} from '@/local-db/research/history/researchHistoryCompare';
import { ResearchHistoryError } from '@/local-db/research/history/researchHistoryErrors';
import { readLinkedNames } from '@/local-db/research/history/researchHistoryLinkedNames';
import { type PaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import { loadSavePointRecords } from '@/local-db/research/history/researchHistorySavePoints';
import {
  getWorkspaceHistoryStore,
  readCurrentPaper,
} from '@/local-db/research/history/researchHistoryWorkspace';

// Stands for the paper as it is now, next to the ids of save points.
export const CURRENT_PAPER = 'CURRENT';

type ComparisonState =
  | { status: 'LOADING' }
  | { status: 'READY'; comparison: PaperComparison }
  | { status: 'FAILED'; error: unknown };

const loadSide = async (
  manuscriptId: string,
  sideId: string,
): Promise<PaperRecords> => {
  if (sideId === CURRENT_PAPER) return readCurrentPaper(manuscriptId);
  const store = getWorkspaceHistoryStore();
  const savePoint = await store.getSavePoint(sideId);
  if (savePoint === undefined) {
    throw new ResearchHistoryError(
      'NOT_FOUND',
      'This save point is no longer in the history.',
    );
  }
  return loadSavePointRecords(store, savePoint);
};

export const useManuscriptComparison = (
  manuscriptId: string,
  beforeId: string,
  afterId: string,
  paperVersion: number,
): ComparisonState => {
  const { flushPendingEdits } = useManuscriptSaveStatus();
  const [state, setState] = useState<ComparisonState>({ status: 'LOADING' });

  useEffect(() => {
    let isCancelled = false;
    const load = async () => {
      await flushPendingEdits();
      const [before, after] = await Promise.all([
        loadSide(manuscriptId, beforeId),
        loadSide(manuscriptId, afterId),
      ]);
      const names = await readLinkedNames(getBridgeDataSource().db, [
        before,
        after,
      ]);
      return comparePapers(before, after, names);
    };
    setState({ status: 'LOADING' });
    load().then(
      (comparison) => {
        if (!isCancelled) setState({ status: 'READY', comparison });
      },
      (error: unknown) => {
        if (!isCancelled) setState({ status: 'FAILED', error });
      },
    );
    return () => {
      isCancelled = true;
    };
  }, [manuscriptId, beforeId, afterId, paperVersion, flushPendingEdits]);

  return state;
};
