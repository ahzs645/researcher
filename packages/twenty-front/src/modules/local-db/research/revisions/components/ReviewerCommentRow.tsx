import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { v4 } from 'uuid';

import { useHeldRecord } from '@/local-db/research/components/composer/hooks/useHeldRecord';
import { useManuscriptDraft } from '@/local-db/research/components/composer/hooks/useManuscriptDraft';
import {
  commentLabel,
  type LinkedPassage,
  parsePassages,
  placePassages,
  type ReviewerComment,
  type ReviewerCommentStatus,
  serializePassages,
  statusAfterReply,
  statusOf,
} from '@/local-db/research/revisions/reviewerComments';
import {
  describeChange,
  passageFromChange,
} from '@/local-db/research/revisions/passageFromChange';
import { type RevisedPaper } from '@/local-db/research/revisions/createMarkedPaper';
import {
  StyledActions,
  StyledBadge,
  StyledField,
  StyledHint,
  StyledInput,
  StyledOption,
  StyledQuote,
  StyledRow,
  StyledRowCopy,
  StyledRowTitle,
  StyledSelect,
  StyledTextarea,
} from '@/local-db/research/submission/components/submissionCardStyles';
import { REVIEWER_COMMENT_STATUS_OPTIONS } from '@/local-db/research/submission/submissionObjectSpecs';

type ReviewerCommentRowProps = {
  comment: ReviewerComment;
  revised: RevisedPaper | null;
  onUpdate: (
    update: Partial<Omit<ReviewerComment, 'id'>>,
    source?: string,
  ) => Promise<boolean>;
  onDelete: () => void;
};

const TONES = { OPEN: 'danger', DRAFTED: 'warning', DONE: 'good' } as const;

export const ReviewerCommentRow = ({
  comment,
  revised,
  onUpdate,
  onDelete,
}: ReviewerCommentRowProps) => {
  useHeldRecord('reviewerComment', comment);
  const [reply, setReply] = useState(comment.replyText ?? '');
  const [change, setChange] = useState(comment.changeText ?? '');
  const [passages, setPassages] = useState(() =>
    parsePassages(comment.passages),
  );
  const source = `reviewer-comment-${comment.id}`;
  const label = commentLabel(comment);
  const values = {
    replyText: reply,
    changeText: change,
    passages: serializePassages(passages),
  };
  // What this form last read or stored. Compared with the record itself, a
  // change from another tab would make the old text here look unsaved.
  const [savedValue, setSavedValue] = useState(() => JSON.stringify(values));

  const store = async (
    next: typeof values,
    nextStatus: ReviewerCommentStatus,
  ): Promise<boolean> => {
    const isSaved = await onUpdate({ ...next, status: nextStatus }, source);
    if (isSaved) setSavedValue(JSON.stringify(next));
    return isSaved;
  };
  const save = async (nextPassages: LinkedPassage[] = passages) => {
    const next = { ...values, passages: serializePassages(nextPassages) };
    return JSON.stringify(next) === savedValue
      ? true
      : store(next, statusAfterReply(comment, reply));
  };
  useManuscriptDraft({
    source,
    value: JSON.stringify(values),
    isDirty: JSON.stringify(values) !== savedValue,
    save: () => save(),
  });
  const savePassages = (next: LinkedPassage[]) => {
    setPassages(next);
    void save(next);
  };
  const changePassage = (id: string, update: Partial<LinkedPassage>) =>
    setPassages(
      passages.map((passage) =>
        passage.id === id ? { ...passage, ...update } : passage,
      ),
    );
  const places = placePassages(values, revised?.pages ?? null);
  const status = statusOf(comment);

  return (
    <StyledRow>
      <StyledRowCopy>
        <StyledActions>
          <StyledRowTitle>{label}</StyledRowTitle>
          <StyledBadge data-tone={TONES[status]}>
            {
              REVIEWER_COMMENT_STATUS_OPTIONS.find(
                ({ value }) => value === status,
              )?.label
            }
          </StyledBadge>
        </StyledActions>
        <StyledQuote>{comment.commentText}</StyledQuote>
        <StyledField>
          Your reply
          <StyledTextarea
            aria-label={`Reply to ${label}`}
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            onBlur={() => void save()}
          />
        </StyledField>
        <StyledField>
          What changed in the paper, in your words (optional)
          <StyledTextarea
            aria-label={`Change for ${label}`}
            value={change}
            onChange={(event) => setChange(event.target.value)}
            onBlur={() => void save()}
          />
        </StyledField>
        {passages.map((passage, index) => {
          const { place, isMissing, isRepeated } = places[index];
          return (
            <StyledQuote as="div" key={passage.id}>
              <StyledHint>
                {isMissing
                  ? 'Not found in the numbered lines of the revised paper.'
                  : (place ??
                    'Read the revised paper to get the line numbers.')}
                {isRepeated ? ' These words stand in more than one place.' : ''}
              </StyledHint>
              <StyledTextarea
                aria-label={`Passage ${index + 1} for ${label}`}
                placeholder="The words as printed. Optional when the place is given."
                value={passage.text}
                onChange={(event) =>
                  changePassage(passage.id, { text: event.target.value })
                }
                onBlur={() => void save()}
              />
              <StyledActions>
                <StyledInput
                  aria-label={`Place of passage ${index + 1} for ${label}`}
                  placeholder="Place in words, instead of line numbers"
                  value={passage.place ?? ''}
                  onChange={(event) =>
                    changePassage(passage.id, { place: event.target.value })
                  }
                  onBlur={() => void save()}
                />
                <Button
                  title="Unlink"
                  ariaLabel={`Unlink passage ${index + 1} from ${label}`}
                  variant="tertiary"
                  size="small"
                  onClick={() =>
                    savePassages(passages.filter(({ id }) => id !== passage.id))
                  }
                />
              </StyledActions>
            </StyledQuote>
          );
        })}
        <StyledActions>
          {revised === null ? null : (
            <StyledSelect
              aria-label={`Link a change to ${label}`}
              value=""
              onChange={(event) => {
                const linked = revised.changes.find(
                  ({ id }) => id === event.target.value,
                );
                if (linked !== undefined) {
                  savePassages([...passages, passageFromChange(linked, v4())]);
                }
              }}
            >
              <option value="">Link a change in the paper…</option>
              {revised.changes.map((item) => (
                <option key={item.id} value={item.id}>
                  {describeChange(item)}
                </option>
              ))}
            </StyledSelect>
          )}
          <Button
            title="Quote a passage"
            ariaLabel={`Quote a passage for ${label}`}
            variant="tertiary"
            size="small"
            onClick={() => setPassages([...passages, { id: v4(), text: '' }])}
          />
          <StyledOption>
            <input
              type="checkbox"
              aria-label={`${label}: no change to the paper`}
              checked={comment.hasNoChange === true}
              onChange={(event) =>
                void onUpdate({ hasNoChange: event.target.checked })
              }
            />
            No change to the paper
          </StyledOption>
        </StyledActions>
      </StyledRowCopy>
      <StyledActions>
        <Button
          title={status === 'DONE' ? 'Back to draft' : 'Mark as done'}
          ariaLabel={`${status === 'DONE' ? 'Back to draft' : 'Mark as done'}: ${label}`}
          variant="secondary"
          size="medium"
          disabled={reply.trim().length === 0}
          onClick={() =>
            void store(values, status === 'DONE' ? 'DRAFTED' : 'DONE')
          }
        />
        <Button
          title="Remove"
          ariaLabel={`Remove ${label}`}
          variant="tertiary"
          size="small"
          onClick={onDelete}
        />
      </StyledActions>
    </StyledRow>
  );
};
