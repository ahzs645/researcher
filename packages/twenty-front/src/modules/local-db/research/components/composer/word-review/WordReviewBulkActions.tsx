import { styled } from '@linaria/react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { isClear, isOpen, type ReviewEntry } from './wordReviewEntries';

type WordReviewBulkActionsProps = {
  entries: ReviewEntry[];
  // What the buttons are about, for someone who hears them.
  scope: string;
  isBusy: boolean;
  onDecide: (entries: ReviewEntry[], state: 'ACCEPTED' | 'REJECTED') => void;
};

const StyledButtons = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

export const WordReviewBulkActions = ({
  entries,
  scope,
  isBusy,
  onDecide,
}: WordReviewBulkActionsProps) => {
  const clear = entries.filter(isClear);
  const open = entries.filter(isOpen);
  if (open.length === 0) return null;
  return (
    <StyledButtons>
      {clear.length > 0 ? (
        <Button
          title={`Accept ${clear.length}`}
          ariaLabel={`Accept ${clear.length} ${scope}`}
          variant="secondary"
          size="medium"
          disabled={isBusy}
          onClick={() => onDecide(clear, 'ACCEPTED')}
        />
      ) : null}
      <Button
        title={`Reject ${open.length}`}
        ariaLabel={`Reject ${open.length} ${scope}`}
        variant="tertiary"
        size="small"
        disabled={isBusy}
        onClick={() => onDecide(open, 'REJECTED')}
      />
    </StyledButtons>
  );
};
