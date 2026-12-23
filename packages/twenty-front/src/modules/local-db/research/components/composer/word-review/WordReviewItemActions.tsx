import { styled } from '@linaria/react';
import { IconCheck, IconPencil, IconX } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type ReviewDecision } from '@/local-db/research/word-review/wordReviewTypes';

import {
  acceptDecision,
  canEditWording,
  isNotice,
  type ReviewEntry,
} from './wordReviewEntries';

type WordReviewItemActionsProps = {
  entry: ReviewEntry;
  isBusy: boolean;
  onDecide: (decision: ReviewDecision | undefined) => void;
  onEdit: () => void;
};

const StyledActions = styled.div`
  align-items: center;
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-wrap: wrap;
  font-size: ${themeCssVariables.font.size.xs};
  gap: ${themeCssVariables.spacing[2]};
`;

const DECIDED: Record<ReviewDecision['state'], string> = {
  ACCEPTED: 'Accepted, not in your paper yet',
  REJECTED: 'Rejected',
  APPLIED: 'Accepted and in your paper',
  SEEN: 'Seen',
};

export const WordReviewItemActions = ({
  entry,
  isBusy,
  onDecide,
  onEdit,
}: WordReviewItemActionsProps) => {
  const { conflict, decision, isKnown, item, standing } = entry;
  const isComment = item.kind === 'COMMENT';

  if (decision !== undefined) {
    return (
      <StyledActions>
        <span>{DECIDED[decision.state]}</span>
        <Button
          title={decision.state === 'APPLIED' ? 'Take up again' : 'Undo'}
          ariaLabel={
            decision.state === 'APPLIED'
              ? 'Take up this change again'
              : 'Undo this decision'
          }
          variant="tertiary"
          size="small"
          disabled={isBusy}
          onClick={() => onDecide(undefined)}
        />
      </StyledActions>
    );
  }
  if (isKnown || standing === 'ALREADY' || isNotice(entry)) return null;

  const accepted = acceptDecision(entry);
  const acceptLabel = isComment
    ? 'Keep in comments'
    : conflict === undefined
      ? 'Accept'
      : 'Take theirs';
  const editLabel = entry.needsOwnWords
    ? 'Write it yourself…'
    : 'Edit, then accept…';
  const rejectLabel = isComment
    ? 'Leave out'
    : conflict === undefined
      ? 'Reject'
      : 'Keep mine';
  if (!isComment && accepted === undefined && !canEditWording(entry)) {
    return (
      <StyledActions>
        <Button
          title="Seen"
          ariaLabel="Seen"
          Icon={IconCheck}
          variant="secondary"
          size="medium"
          disabled={isBusy}
          onClick={() => onDecide({ state: 'SEEN' })}
        />
      </StyledActions>
    );
  }
  return (
    <StyledActions>
      {accepted === undefined ? null : (
        <Button
          title={acceptLabel}
          ariaLabel={acceptLabel}
          Icon={IconCheck}
          variant="secondary"
          size="medium"
          disabled={isBusy}
          onClick={() => onDecide(accepted)}
        />
      )}
      {canEditWording(entry) ? (
        <Button
          title={editLabel}
          ariaLabel={editLabel}
          Icon={IconPencil}
          variant="tertiary"
          size="medium"
          disabled={isBusy}
          onClick={onEdit}
        />
      ) : null}
      <Button
        title={rejectLabel}
        ariaLabel={rejectLabel}
        Icon={IconX}
        variant="secondary"
        size="medium"
        disabled={isBusy}
        onClick={() => onDecide({ state: 'REJECTED' })}
      />
    </StyledActions>
  );
};
