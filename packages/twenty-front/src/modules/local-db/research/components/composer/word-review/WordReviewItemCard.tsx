import { styled } from '@linaria/react';
import { isDefined } from 'twenty-shared/utils';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type ReviewDecision } from '@/local-db/research/word-review/wordReviewTypes';

import { WordReviewChangeText } from './WordReviewChangeText';
import { WordReviewCommentThread } from './WordReviewCommentThread';
import { WordReviewConflict } from './WordReviewConflict';
import { type ReviewEntry } from './wordReviewEntries';
import { WordReviewItemActions } from './WordReviewItemActions';
import {
  describeAuthor,
  describeCaution,
  describeFileDate,
  describeStanding,
  KIND_LABELS,
  listRemovedTokens,
} from './wordReviewLabels';
import { WordReviewWordingEditor } from './WordReviewWordingEditor';

type WordReviewItemCardProps = {
  entry: ReviewEntry;
  isEditing: boolean;
  isBusy: boolean;
  onDecide: (decision: ReviewDecision | undefined) => void;
  onEdit: (isEditing: boolean) => void;
};

const StyledCard = styled.article<{ tone: 'OPEN' | 'TAKEN' | 'LEFT' }>`
  background: ${themeCssVariables.background.primary};
  border: 1px solid
    ${({ tone }) =>
      tone === 'TAKEN'
        ? themeCssVariables.color.green
        : tone === 'LEFT'
          ? themeCssVariables.border.color.strong
          : themeCssVariables.color.blue};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
  padding: ${themeCssVariables.spacing[3]};
  /* So the card the keyboard goes to is not under the bar below. */
  scroll-margin: 40px 0 140px;

  &:focus-visible {
    outline: 2px solid ${themeCssVariables.color.blue};
    outline-offset: 1px;
  }
`;

const StyledOrigin = styled.header`
  color: ${themeCssVariables.font.color.tertiary};
  display: flex;
  flex-wrap: wrap;
  font-size: ${themeCssVariables.font.size.xs};
  gap: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};

  & strong {
    color: ${themeCssVariables.font.color.secondary};
    font-weight: ${themeCssVariables.font.weight.medium};
  }
`;

const StyledNote = styled.p<{ isWarning?: boolean }>`
  color: ${({ isWarning }) =>
    isWarning === true
      ? themeCssVariables.color.orange
      : themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.xs};
  line-height: 1.5;
  margin: 0;
  overflow-wrap: anywhere;
`;

const toneOf = ({ decision, isKnown, standing }: ReviewEntry) => {
  if (decision?.state === 'ACCEPTED' || decision?.state === 'APPLIED') {
    return 'TAKEN';
  }
  return decision !== undefined || isKnown || standing === 'ALREADY'
    ? 'LEFT'
    : 'OPEN';
};

export const WordReviewItemCard = ({
  entry,
  isEditing,
  isBusy,
  onDecide,
  onEdit,
}: WordReviewItemCardProps) => {
  const { conflict, decision, editable, item, standing } = entry;
  const caution = describeCaution(entry);
  const standingNote = describeStanding(entry);
  const removedTokens = listRemovedTokens(entry);
  const date = describeFileDate(item.date);
  const startText = decision?.text ?? conflict?.theirs ?? editable ?? '';
  const showsConflict =
    conflict !== undefined && decision?.state !== 'APPLIED' && !isEditing;

  return (
    <StyledCard
      tone={toneOf(entry)}
      tabIndex={0}
      data-entry-id={entry.id}
      aria-label={`${KIND_LABELS[item.kind]}, ${describeAuthor(item)}`}
    >
      <StyledOrigin>
        <strong>{KIND_LABELS[item.kind]}</strong>
        <span>{describeAuthor(item)}</span>
        {date.length > 0 ? <span>{date}</span> : null}
        {item.comment?.isResolved === true ? <span>Resolved</span> : null}
      </StyledOrigin>
      <WordReviewChangeText item={item} />
      {item.kind === 'COMMENT' ? (
        <WordReviewCommentThread entry={entry} />
      ) : null}
      {isDefined(item.detail) ? <StyledNote>{item.detail}</StyledNote> : null}
      {isDefined(caution) ? <StyledNote isWarning>{caution}</StyledNote> : null}
      {isDefined(removedTokens) ? (
        <StyledNote>{removedTokens}</StyledNote>
      ) : null}
      {isDefined(standingNote) ? (
        <StyledNote isWarning={standing === 'CONFLICT' || entry.isOutOfDate}>
          {standingNote}
        </StyledNote>
      ) : null}
      {showsConflict ? (
        <WordReviewConflict conflict={conflict} author={describeAuthor(item)} />
      ) : null}
      {isDefined(decision?.text) &&
      decision.text.trim() !== item.added.trim() &&
      !isEditing ? (
        <StyledNote>
          Wording you chose: {decision.text || '(nothing)'}
        </StyledNote>
      ) : null}
      {isEditing ? (
        <WordReviewWordingEditor
          initialText={startText}
          submitLabel="Accept this wording"
          onCancel={() => onEdit(false)}
          onSubmit={(text) => {
            onEdit(false);
            onDecide({
              state: 'ACCEPTED',
              text,
              ...(conflict === undefined ? {} : { mine: conflict.mine }),
            });
          }}
        />
      ) : (
        <WordReviewItemActions
          entry={entry}
          isBusy={isBusy}
          onDecide={onDecide}
          onEdit={() => onEdit(true)}
        />
      )}
    </StyledCard>
  );
};
