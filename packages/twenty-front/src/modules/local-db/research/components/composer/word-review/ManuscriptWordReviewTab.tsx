import { useState } from 'react';

import { useDeletedSnackBar } from '@/local-db/research/components/composer/hooks/useDeletedSnackBar';
import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { isResearchHistoryAvailable } from '@/local-db/research/history/researchHistoryWorkspace';
import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  type StoredReview,
  WORD_REVIEW_OBJECT_NAME,
} from '@/local-db/research/word-review/reviewStore';
import { WordReviewError } from '@/local-db/research/word-review/wordReviewErrors';
import {
  bringBackWordFile,
  deleteReview,
} from '@/local-db/research/word-review/wordReviewWorkspace';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

import { useStoredReviews } from './useStoredReviews';
import { WordReviewScreen } from './WordReviewScreen';
import { WordReviewStart } from './WordReviewStart';

type AvailableWordReviewProps = {
  bundle: ManuscriptBundle;
  onApplied: () => Promise<void>;
  onApplyingChange: (isApplying: boolean) => void;
};

type ManuscriptWordReviewTabProps = AvailableWordReviewProps;

const AvailableWordReview = ({
  bundle,
  onApplied,
  onApplyingChange,
}: AvailableWordReviewProps) => {
  // A change can be in a part that has been switched off since.
  const { sections, figures, manuscript } =
    bundle.sourceInput.storedInput ?? bundle.sourceInput;
  const reviews = useStoredReviews(manuscript.id);
  const { enqueueErrorSnackBar, enqueueInfoSnackBar } = useSnackBar();
  const showDeleted = useDeletedSnackBar();
  const [openId, setOpenId] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);

  const bringBack = async (file: File) => {
    if (isReading) return;
    setIsReading(true);
    try {
      const { review, isKnown } = await bringBackWordFile(file, bundle);
      setOpenId(review.id);
      if (isKnown) {
        enqueueInfoSnackBar({
          message:
            'This file was brought back before. Your decisions are still here.',
        });
      }
    } catch (error) {
      enqueueErrorSnackBar({
        message:
          error instanceof WordReviewError
            ? error.message
            : 'This file could not be read. Nothing was changed.',
      });
    } finally {
      setIsReading(false);
    }
  };

  const remove = async ({ id, file }: StoredReview) => {
    try {
      await deleteReview(id);
      showDeleted(
        WORD_REVIEW_OBJECT_NAME,
        [id],
        `Removed “${file.fileName}” from the list`,
      );
    } catch {
      enqueueErrorSnackBar({ message: 'Could not remove this file' });
    }
  };

  return openId === null ? (
    <WordReviewStart
      reviews={reviews}
      isReading={isReading}
      onFile={(file) => void bringBack(file)}
      onOpen={setOpenId}
      onRemove={(review) => void remove(review)}
    />
  ) : (
    <WordReviewScreen
      key={openId}
      manuscriptId={manuscript.id}
      reviewId={openId}
      sections={sections}
      figures={figures}
      onClose={() => setOpenId(null)}
      onApplied={onApplied}
      onApplyingChange={onApplyingChange}
    />
  );
};

export const ManuscriptWordReviewTab = ({
  bundle,
  onApplied,
  onApplyingChange,
}: ManuscriptWordReviewTabProps) =>
  isResearchHistoryAvailable() ? (
    <AvailableWordReview
      key={bundle.sourceInput.manuscript.id}
      bundle={bundle}
      onApplied={onApplied}
      onApplyingChange={onApplyingChange}
    />
  ) : (
    <StyledExportCard>
      <StyledExportCardTitle>
        Bringing back a Word file is not available here
      </StyledExportCardTitle>
      <StyledExportCardDescription>
        It works on papers kept in this browser, and this workspace keeps its
        papers on a server.
      </StyledExportCardDescription>
    </StyledExportCard>
  );
