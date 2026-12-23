import { styled } from '@linaria/react';
import { useState } from 'react';
import { IconChevronLeft } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { StyledExportCardTitle } from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import {
  type FigureLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

import { useApplyWordReview } from './useApplyWordReview';
import { useWordReview } from './useWordReview';
import { WordReviewBulkActions } from './WordReviewBulkActions';
import {
  countEntries,
  decideAll,
  filterEntries,
  groupEntries,
  listAuthors,
  type ReviewEntry,
  type ReviewFilter,
} from './wordReviewEntries';
import { WordReviewFilters } from './WordReviewFilters';
import { WordReviewList } from './WordReviewList';
import { WordReviewSummary } from './WordReviewSummary';

export type WordReviewScreenProps = {
  manuscriptId: string;
  reviewId: string;
  sections: SectionLike[];
  figures: FigureLike[];
  onClose: () => void;
  // Resolves once the page shows the changed records.
  onApplied: () => Promise<void>;
  // True while the paper is being written: no editor may open on old text.
  onApplyingChange: (isApplying: boolean) => void;
};

const StyledScreen = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
  min-width: 0;
`;

const StyledTitle = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};

  & h2 {
    min-width: 0;
    overflow-wrap: anywhere;
  }
`;

const StyledTools = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[3]};
  justify-content: space-between;
`;

const StyledApplyBar = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  bottom: 0;
  box-shadow: ${themeCssVariables.boxShadow.light};
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-wrap: wrap;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[4]};
  padding: ${themeCssVariables.spacing[3]};
  position: sticky;
  z-index: 1;
`;

const StyledMessage = styled.p`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};
  margin: 0;
`;

export const WordReviewScreen = ({
  manuscriptId,
  reviewId,
  sections,
  figures,
  onClose,
  onApplied,
  onApplyingChange,
}: WordReviewScreenProps) => {
  const { decide, entries, isLoading, isMissing, review, undo } = useWordReview(
    manuscriptId,
    reviewId,
  );
  const { enqueueSuccessSnackBar } = useSnackBar();
  const [filter, setFilter] = useState<ReviewFilter>({
    shown: 'ALL',
    author: null,
  });
  const { apply, isApplying } = useApplyWordReview({
    manuscriptId,
    reviewId,
    onApplied,
    onApplyingChange,
  });

  const backButton = (
    <Button
      title="All files"
      Icon={IconChevronLeft}
      variant="secondary"
      size="medium"
      onClick={onClose}
    />
  );
  if (isLoading) {
    return <StyledMessage role="status">Opening the file…</StyledMessage>;
  }
  if (isMissing || review === undefined) {
    return (
      <StyledScreen>
        <StyledTitle>{backButton}</StyledTitle>
        <StyledMessage role="alert">
          This file is no longer in the workspace.
        </StyledMessage>
      </StyledScreen>
    );
  }

  const shown = filterEntries(entries, filter);
  const counts = countEntries(entries);
  const decideMany = (
    chosen: ReviewEntry[],
    state: 'ACCEPTED' | 'REJECTED',
  ) => {
    void decide(decideAll(chosen, { state }));
    enqueueSuccessSnackBar({
      message: `${state === 'ACCEPTED' ? 'Accepted' : 'Rejected'} ${chosen.length}`,
      options: {
        buttonLabel: 'Undo',
        buttonOnClick: () =>
          void undo(chosen.flatMap(({ itemIds }) => itemIds)),
      },
    });
  };

  return (
    <StyledScreen>
      <StyledTitle>
        {backButton}
        <StyledExportCardTitle>{review.file.fileName}</StyledExportCardTitle>
      </StyledTitle>
      <WordReviewSummary file={review.file} entries={entries} />
      {entries.length === 0 ? null : (
        <>
          <StyledTools>
            <WordReviewFilters
              entries={entries}
              authors={listAuthors(entries)}
              filter={filter}
              onChange={setFilter}
            />
            <WordReviewBulkActions
              entries={shown}
              scope="of those shown"
              isBusy={isApplying}
              onDecide={decideMany}
            />
          </StyledTools>
          {shown.length === 0 ? (
            <StyledMessage>Nothing here with this filter.</StyledMessage>
          ) : (
            <WordReviewList
              groups={groupEntries(shown, sections, figures)}
              isBusy={isApplying}
              onDecide={(changes) => void decide(changes)}
              onDecideMany={decideMany}
            />
          )}
          <StyledApplyBar>
            <Button
              title={
                isApplying
                  ? 'Changing the paper…'
                  : counts.accepted === 0
                    ? 'Put accepted into the paper'
                    : `Put ${counts.accepted} accepted into the paper`
              }
              variant="primary"
              accent="blue"
              size="medium"
              disabled={counts.accepted === 0 || isApplying}
              onClick={() => void apply()}
            />
            <span role="status">
              {counts.accepted} accepted · {counts.rejected} rejected ·{' '}
              {counts.open} to decide
              {counts.applied > 0 ? ` · ${counts.applied} in your paper` : ''}
            </span>
          </StyledApplyBar>
        </>
      )}
    </StyledScreen>
  );
};
