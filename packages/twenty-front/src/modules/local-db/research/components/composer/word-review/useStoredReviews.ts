import { useEffect, useState } from 'react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { subscribeToWorkspaceChanges } from '@/local-db/data-source/workspaceChanges';
import {
  listReviews,
  type StoredReview,
  WORD_REVIEW_OBJECT_NAME,
} from '@/local-db/research/word-review/reviewStore';

// The Word files brought back to one paper; undefined until they are read.
export const useStoredReviews = (
  manuscriptId: string,
): StoredReview[] | undefined => {
  const [reviews, setReviews] = useState<StoredReview[]>();

  useEffect(() => {
    const { db } = getBridgeDataSource();
    let isCurrent = true;
    const load = async () => {
      const stored = await listReviews(db, manuscriptId).catch(() => []);
      if (isCurrent) setReviews(stored);
    };
    void load();
    const unsubscribe = subscribeToWorkspaceChanges(
      db.name,
      ({ objectName }) => {
        if (objectName === WORD_REVIEW_OBJECT_NAME) void load();
      },
    );
    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, [manuscriptId]);

  return reviews;
};
