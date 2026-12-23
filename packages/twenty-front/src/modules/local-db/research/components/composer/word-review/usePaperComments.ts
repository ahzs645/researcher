import { useEffect, useState } from 'react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { subscribeToWorkspaceChanges } from '@/local-db/data-source/workspaceChanges';
import { isResearchHistoryAvailable } from '@/local-db/research/history/researchHistoryWorkspace';
import {
  COMMENT_OBJECT_NAME,
  type CommentRecord,
} from '@/local-db/research/word-review/comments/commentFields';
import { listComments } from '@/local-db/research/word-review/comments/commentStore';

const NO_COMMENTS: CommentRecord[] = [];

// The comments of a paper, kept up to date with this tab and the others.
export const usePaperComments = (manuscriptId: string): CommentRecord[] => {
  const [loaded, setLoaded] = useState<{
    manuscriptId: string;
    comments: CommentRecord[];
  }>();

  useEffect(() => {
    if (!isResearchHistoryAvailable()) return;
    const { db } = getBridgeDataSource();
    let isCurrent = true;
    const load = async () => {
      try {
        const comments = await listComments(db, manuscriptId);
        if (isCurrent) setLoaded({ manuscriptId, comments });
      } catch {
        // The list stays as it was; the next change reads it again.
      }
    };
    void load();
    const unsubscribe = subscribeToWorkspaceChanges(
      db.name,
      ({ objectName }) => {
        if (objectName === COMMENT_OBJECT_NAME) void load();
      },
    );
    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, [manuscriptId]);

  return loaded?.manuscriptId === manuscriptId ? loaded.comments : NO_COMMENTS;
};
