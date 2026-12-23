import { useCallback, useEffect, useState } from 'react';

import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { type RestoreScope } from '@/local-db/research/history/researchHistoryRestore';
import { type HistoryUsage } from '@/local-db/research/history/researchHistoryStore';
import {
  type ContentHash,
  type SavePoint,
} from '@/local-db/research/history/researchHistoryTypes';
import {
  getWorkspaceHistoryStore,
  recordSavePoint,
  restoreFromSavePoint,
} from '@/local-db/research/history/researchHistoryWorkspace';

type BrowserStorage = { usage: number; quota: number };

export type ManuscriptHistory = {
  savePoints: SavePoint[];
  headId: ContentHash | undefined;
  usage: HistoryUsage;
  browserStorage: BrowserStorage | null;
};

type HistoryState =
  | { status: 'LOADING' }
  | { status: 'READY'; history: ManuscriptHistory }
  | { status: 'FAILED'; error: unknown };

export type HistoryAction = 'SAVING' | 'RESTORING' | 'REMOVING';

const readBrowserStorage = async (): Promise<BrowserStorage | null> => {
  try {
    const { usage, quota } = await navigator.storage.estimate();
    return usage === undefined || quota === undefined ? null : { usage, quota };
  } catch {
    return null;
  }
};

const readHistory = async (
  manuscriptId: string,
): Promise<ManuscriptHistory> => {
  const store = getWorkspaceHistoryStore();
  const [savePoints, headId, usage, browserStorage] = await Promise.all([
    store.listSavePoints(manuscriptId),
    store.getHead(manuscriptId),
    store.getUsage(manuscriptId),
    readBrowserStorage(),
  ]);
  return { savePoints, headId, usage, browserStorage };
};

// The save points of one paper, and the three things an author does with them.
// Each action rejects with a reason fit to show.
export const useManuscriptHistory = (manuscriptId: string) => {
  const { flushPendingEdits } = useManuscriptSaveStatus();
  const [state, setState] = useState<HistoryState>({ status: 'LOADING' });
  const [activeAction, setActiveAction] = useState<HistoryAction | null>(null);
  // Goes up when the stored paper may differ, so an open comparison is redone.
  const [paperVersion, setPaperVersion] = useState(0);

  const reload = useCallback(async () => {
    try {
      const history = await readHistory(manuscriptId);
      setState({ status: 'READY', history });
    } catch (error) {
      setState({ status: 'FAILED', error });
    }
  }, [manuscriptId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const runAction = async <TResult>(
    action: HistoryAction,
    operation: () => Promise<TResult>,
  ): Promise<TResult> => {
    setActiveAction(action);
    try {
      // The text typed last may still be on its way to the store.
      await flushPendingEdits();
      return await operation();
    } finally {
      await reload();
      setPaperVersion((version) => version + 1);
      setActiveAction(null);
    }
  };

  return {
    state,
    activeAction,
    paperVersion,
    addSavePoint: (message: string) =>
      runAction('SAVING', () =>
        recordSavePoint({ manuscriptId, kind: 'MANUAL', message }),
      ),
    restore: (
      savePoint: SavePoint,
      scope: RestoreScope,
      messages: { beforeMessage: string; afterMessage: string },
    ) =>
      runAction('RESTORING', () =>
        restoreFromSavePoint(savePoint, scope, messages),
      ),
    removeSavePoints: (ids: ContentHash[]) =>
      runAction('REMOVING', () =>
        getWorkspaceHistoryStore().removeAutomaticSavePoints(ids),
      ),
  };
};
