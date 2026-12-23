import { useEffect, useMemo, useState } from 'react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { subscribeToWorkspaceChanges } from '@/local-db/data-source/workspaceChanges';
import { usePaperComments } from '@/local-db/research/components/composer/word-review/usePaperComments';
import { readCurrentPaper } from '@/local-db/research/history/researchHistoryWorkspace';
import { currentTexts } from '@/local-db/research/word-review/applyReview';
import {
  readReview,
  type StoredReview,
  WORD_REVIEW_OBJECT_NAME,
} from '@/local-db/research/word-review/reviewStore';
import { decideReviewItems } from '@/local-db/research/word-review/wordReviewWorkspace';
import { type ReviewDecision } from '@/local-db/research/word-review/wordReviewTypes';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

import { buildReviewEntries } from './wordReviewEntries';

type Loaded = {
  review: StoredReview;
  texts: Record<string, string | undefined>;
};

const WATCHED_OBJECTS = [
  WORD_REVIEW_OBJECT_NAME,
  'manuscript',
  'manuscriptSection',
  'figure',
];

// One returned file beside the paper as it is stored now. Each decision is
// saved as it is made, so closing the page loses nothing.
export const useWordReview = (manuscriptId: string, reviewId: string) => {
  const { enqueueErrorSnackBar } = useSnackBar();
  const comments = usePaperComments(manuscriptId);
  const [loaded, setLoaded] = useState<Loaded | 'MISSING'>();

  const load = async (): Promise<Loaded | 'MISSING'> => {
    const review = await readReview(getBridgeDataSource().db, reviewId);
    if (review === undefined) return 'MISSING';
    return {
      review,
      texts: currentTexts(
        await readCurrentPaper(manuscriptId),
        Object.keys(review.file.sources),
      ),
    };
  };

  useEffect(() => {
    let isCurrent = true;
    const refresh = async () => {
      try {
        const next = await load();
        if (isCurrent) setLoaded(next);
      } catch {
        // What is on screen stays; applying checks everything again.
      }
    };
    void refresh();
    const unsubscribe = subscribeToWorkspaceChanges(
      getBridgeDataSource().db.name,
      ({ objectName }) => {
        if (WATCHED_OBJECTS.includes(objectName)) void refresh();
      },
    );
    return () => {
      isCurrent = false;
      unsubscribe();
    };
    // `load` reads only these two.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manuscriptId, reviewId]);

  const entries = useMemo(
    () =>
      loaded === undefined || loaded === 'MISSING'
        ? []
        : buildReviewEntries(loaded.review, loaded.texts, comments),
    [loaded, comments],
  );

  const decide = async (
    changes: Record<string, ReviewDecision | undefined>,
  ): Promise<void> => {
    if (Object.keys(changes).length === 0) return;
    // Shown at once; the stored decisions follow.
    setLoaded((current) => {
      if (current === undefined || current === 'MISSING') return current;
      const decisions = { ...current.review.decisions };
      for (const [id, decision] of Object.entries(changes)) {
        if (decision === undefined) delete decisions[id];
        else decisions[id] = decision;
      }
      return { ...current, review: { ...current.review, decisions } };
    });
    try {
      await decideReviewItems(reviewId, changes);
    } catch {
      enqueueErrorSnackBar({ message: 'Could not save this decision' });
      setLoaded(await load().catch(() => undefined));
    }
  };

  // What went into the paper in the meantime stays decided.
  const undo = async (ids: string[]): Promise<void> => {
    const stored = await readReview(getBridgeDataSource().db, reviewId).catch(
      () => undefined,
    );
    if (stored === undefined) return;
    await decide(
      Object.fromEntries(
        ids
          .filter((id) => stored.decisions[id]?.state !== 'APPLIED')
          .map((id) => [id, undefined]),
      ),
    );
  };

  return {
    isLoading: loaded === undefined,
    isMissing: loaded === 'MISSING',
    review:
      loaded === undefined || loaded === 'MISSING' ? undefined : loaded.review,
    entries,
    decide,
    undo,
  };
};
