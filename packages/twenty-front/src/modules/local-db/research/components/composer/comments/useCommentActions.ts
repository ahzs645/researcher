import { useDeletedSnackBar } from '@/local-db/research/components/composer/hooks/useDeletedSnackBar';
import {
  COMMENT_OBJECT_NAME,
  type CommentRecord,
} from '@/local-db/research/word-review/comments/commentFields';
import { type NewComment } from '@/local-db/research/word-review/comments/commentStore';
import {
  deleteComment,
  editComment,
  writeComment,
} from '@/local-db/research/word-review/wordReviewWorkspace';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

export const useCommentActions = (manuscriptId: string) => {
  const { enqueueErrorSnackBar } = useSnackBar();
  const showDeleted = useDeletedSnackBar();

  const attempt = async (
    action: () => Promise<void>,
    message: string,
  ): Promise<boolean> => {
    try {
      await action();
      return true;
    } catch {
      enqueueErrorSnackBar({ message });
      return false;
    }
  };

  const add = (comment: Omit<NewComment, 'manuscriptId'>): Promise<boolean> =>
    attempt(
      () => writeComment({ ...comment, manuscriptId }),
      'Could not save this comment',
    );

  const resolve = ({ id }: CommentRecord, isResolved: boolean) =>
    attempt(() => editComment(id, { isResolved }), 'Could not save this');

  const remove = ({ id }: CommentRecord) =>
    attempt(async () => {
      const ids = await deleteComment(id);
      showDeleted(COMMENT_OBJECT_NAME, ids, 'Comment deleted');
    }, 'Could not delete this comment');

  return { add, remove, resolve };
};
