import { useState } from 'react';

import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { describeHistoryError } from '@/local-db/research/history/researchHistoryErrors';
import { WordReviewError } from '@/local-db/research/word-review/wordReviewErrors';
import { applyWordReview } from '@/local-db/research/word-review/wordReviewWorkspace';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

const countOf = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

export const useApplyWordReview = ({
  manuscriptId,
  reviewId,
  onApplied,
  onApplyingChange,
}: {
  manuscriptId: string;
  reviewId: string;
  onApplied: () => Promise<void>;
  onApplyingChange: (isApplying: boolean) => void;
}) => {
  const { flushPendingEdits } = useManuscriptSaveStatus();
  const {
    enqueueErrorSnackBar,
    enqueueInfoSnackBar,
    enqueueSuccessSnackBar,
    enqueueWarningSnackBar,
  } = useSnackBar();
  const [isApplying, setIsApplying] = useState(false);

  const apply = async () => {
    if (isApplying) return;
    setIsApplying(true);
    onApplyingChange(true);
    try {
      await flushPendingEdits();
      const result = await applyWordReview(manuscriptId, reviewId);
      if (result.status === 'NOTHING_ACCEPTED') {
        enqueueInfoSnackBar({ message: 'Nothing is accepted yet.' });
        return;
      }
      if (result.status === 'WAITING') {
        enqueueWarningSnackBar({
          message:
            'Your paper changed in the same words. Look at the marked changes again. Nothing was changed.',
        });
        return;
      }
      await onApplied();
      const done = [
        ...(result.changeCount > 0
          ? [countOf(result.changeCount, 'change', 'changes')]
          : []),
        ...(result.commentCount > 0
          ? [countOf(result.commentCount, 'comment', 'comments')]
          : []),
      ].join(' and ');
      enqueueSuccessSnackBar({
        message: `${done} put into the paper. The version before is in History.`,
      });
      if (result.waiting.length > 0) {
        enqueueWarningSnackBar({
          message: `${countOf(result.waiting.length, 'accepted change waits', 'accepted changes wait')}: another change was made to the same words. Decide again.`,
        });
      }
    } catch (error) {
      enqueueErrorSnackBar({
        message:
          error instanceof WordReviewError
            ? error.message
            : describeHistoryError(error),
      });
    } finally {
      setIsApplying(false);
      onApplyingChange(false);
    }
  };

  return { apply, isApplying };
};
