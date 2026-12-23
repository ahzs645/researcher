import { useMemo } from 'react';
import { v4 } from 'uuid';

import { useDeletedSnackBar } from '@/local-db/research/components/composer/hooks/useDeletedSnackBar';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import {
  type ReviewerComment,
  sortComments,
} from '@/local-db/research/revisions/reviewerComments';
import { type ReviewDraft } from '@/local-db/research/revisions/reviewSplit';
import { REVIEWER_COMMENT_OBJECT_NAME } from '@/local-db/research/submission/submissionObjectSpecs';
import { useCreateOneRecord } from '@/object-record/hooks/useCreateOneRecord';
import { useDeleteOneRecord } from '@/object-record/hooks/useDeleteOneRecord';
import { useFindManyRecords } from '@/object-record/hooks/useFindManyRecords';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';

const COMMENT_GQL = {
  id: true,
  name: true,
  createdAt: true,
  reviewer: true,
  commentNumber: true,
  commentText: true,
  replyText: true,
  changeText: true,
  passages: true,
  status: true,
  hasNoChange: true,
  orderIndex: true,
  submissionRoundId: true,
  manuscriptId: true,
};

export const useReviewerComments = (manuscriptId: string) => {
  const { records, refetch } = useFindManyRecords({
    objectNameSingular: REVIEWER_COMMENT_OBJECT_NAME,
    recordGqlFields: COMMENT_GQL,
    filter: { manuscriptId: { eq: manuscriptId } },
  });
  const { createOneRecord } = useCreateOneRecord({
    objectNameSingular: REVIEWER_COMMENT_OBJECT_NAME,
    recordGqlFields: COMMENT_GQL,
  });
  const { updateOneRecord } = useUpdateOneRecord();
  const { deleteOneRecord } = useDeleteOneRecord({
    objectNameSingular: REVIEWER_COMMENT_OBJECT_NAME,
  });
  const { trackSave } = useManuscriptSaveStatus();
  const showDeleted = useDeletedSnackBar();
  const comments = useMemo(
    () => sortComments(records as unknown as ReviewerComment[]),
    [records],
  );

  // Numbers go on from those the same reviewer already has in this round.
  const addComments = (roundId: string, drafts: ReviewDraft[]): Promise<void> =>
    trackSave(async () => {
      const ofRound = comments.filter(
        ({ submissionRoundId }) => submissionRoundId === roundId,
      );
      const lastNumber = new Map<string, number>();
      for (const { reviewer, commentNumber } of ofRound) {
        const name = reviewer?.trim() ?? '';
        lastNumber.set(
          name,
          Math.max(lastNumber.get(name) ?? 0, commentNumber ?? 0),
        );
      }
      const firstIndex =
        Math.max(-1, ...ofRound.map(({ orderIndex }) => orderIndex ?? 0)) + 1;
      const createdIds: string[] = [];
      try {
        // One by one: a browser workspace has no way to create several.
        for (const [index, draft] of drafts.entries()) {
          const reviewer = draft.reviewer.trim() || 'Reviewer';
          const commentNumber = (lastNumber.get(reviewer) ?? 0) + 1;
          lastNumber.set(reviewer, commentNumber);
          const id = v4();
          await createOneRecord({
            id,
            name: `${reviewer}, comment ${commentNumber}`,
            manuscriptId,
            submissionRoundId: roundId,
            reviewer,
            commentNumber,
            commentText: draft.text,
            status: 'OPEN',
            hasNoChange: false,
            orderIndex: firstIndex + index,
          });
          createdIds.push(id);
        }
      } catch (error) {
        // All or none: the author tries again with the same pieces.
        for (const id of createdIds) await deleteOneRecord(id);
        throw error;
      }
      await refetch();
    });

  const updateComment = (
    commentId: string,
    update: Partial<Omit<ReviewerComment, 'id'>>,
    source?: string,
  ): Promise<void> =>
    trackSave(async () => {
      await updateOneRecord({
        objectNameSingular: REVIEWER_COMMENT_OBJECT_NAME,
        idToUpdate: commentId,
        updateOneRecordInput: update,
      });
      await refetch();
    }, source);

  const deleteComment = async (commentId: string): Promise<void> => {
    await trackSave(() => deleteOneRecord(commentId));
    await refetch();
    showDeleted(REVIEWER_COMMENT_OBJECT_NAME, [commentId], 'Comment removed');
  };

  return { comments, addComments, updateComment, deleteComment };
};
