import { useRef, useState } from 'react';
import { Button } from 'twenty-ui/input';

import { useManuscriptDraft } from '@/local-db/research/components/composer/hooks/useManuscriptDraft';
import { readReviewFile } from '@/local-db/research/revisions/readReviewFile';
import {
  joinWithPrevious,
  renameReviewer,
  type ReviewDraft,
  splitDraftAt,
  splitReviews,
} from '@/local-db/research/revisions/reviewSplit';
import {
  StyledActions,
  StyledField,
  StyledHint,
  StyledInput,
  StyledRow,
  StyledRowCopy,
  StyledRows,
  StyledTextarea,
} from '@/local-db/research/submission/components/submissionCardStyles';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

type ReviewImportProps = {
  onAdd: (drafts: ReviewDraft[]) => Promise<void>;
  // Absent while there is nothing to go back to.
  onClose?: () => void;
};

export const ReviewImport = ({ onAdd, onClose }: ReviewImportProps) => {
  const { enqueueErrorSnackBar } = useSnackBar();
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState<ReviewDraft[] | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // Where the cursor was last, by comment, for “Split at the cursor”.
  // oxlint-disable-next-line twenty/no-state-useref
  const cursors = useRef<Record<number, number>>({});
  useManuscriptDraft({
    source: 'review-import',
    value: [text, drafts],
    isDirty: text.trim().length > 0,
  });

  const change = (next: ReviewDraft[]) => {
    cursors.current = {};
    setDrafts(next);
  };
  const readFile = async (file: File | undefined) => {
    if (file === undefined) return;
    try {
      const content = await readReviewFile(file);
      setText((current) =>
        current.trim().length === 0 ? content : `${current}\n\n${content}`,
      );
    } catch (error) {
      enqueueErrorSnackBar({
        message:
          error instanceof Error ? error.message : 'The file cannot be read',
      });
    }
  };
  const add = async () => {
    if (drafts === null || isAdding) return;
    setIsAdding(true);
    try {
      await onAdd(drafts.filter((draft) => draft.text.trim().length > 0));
      onClose?.();
    } catch {
      enqueueErrorSnackBar({ message: 'Could not add the comments' });
      setIsAdding(false);
    }
  };

  if (drafts === null) {
    return (
      <>
        <StyledField>
          Paste the reviews, with the names of the reviewers
          <StyledTextarea
            aria-label="Reviews"
            rows={8}
            value={text}
            placeholder={'Reviewer 1\n1. …\n2. …\n\nReviewer 2\n1. …'}
            onChange={(event) => setText(event.target.value)}
          />
        </StyledField>
        <StyledActions>
          <Button
            title="Split into comments"
            variant="primary"
            accent="blue"
            size="medium"
            disabled={text.trim().length === 0}
            onClick={() => change(splitReviews(text))}
          />
          <Button
            title="Open a Word or text file"
            variant="secondary"
            size="medium"
            onClick={() => fileInput.current?.click()}
          />
          {onClose === undefined ? null : (
            <Button
              title="Cancel"
              variant="tertiary"
              size="small"
              onClick={onClose}
            />
          )}
          <input
            ref={fileInput}
            type="file"
            accept=".docx,.txt,.md"
            aria-label="Review file"
            hidden
            onChange={(event) => {
              void readFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </StyledActions>
      </>
    );
  }

  return (
    <>
      <StyledHint>
        Check where the reviews were cut. Each piece gets a reply of its own.
        Nothing is stored until you confirm.
      </StyledHint>
      <StyledRows>
        {drafts.map((draft, index) => {
          const name = `piece ${index + 1}`;
          return (
            <StyledRow key={index}>
              <StyledRowCopy>
                <StyledInput
                  aria-label={`Reviewer of ${name}`}
                  value={draft.reviewer}
                  onChange={(event) =>
                    setDrafts(renameReviewer(drafts, index, event.target.value))
                  }
                />
                <StyledTextarea
                  aria-label={`Text of ${name}`}
                  value={draft.text}
                  onSelect={(event) => {
                    cursors.current[index] = event.currentTarget.selectionStart;
                  }}
                  onChange={(event) =>
                    setDrafts(
                      drafts.map((other, position) =>
                        position === index
                          ? { ...other, text: event.target.value }
                          : other,
                      ),
                    )
                  }
                />
                <StyledActions>
                  <Button
                    title="Split at the cursor"
                    ariaLabel={`Split ${name} at the cursor`}
                    variant="tertiary"
                    size="small"
                    onClick={() =>
                      change(
                        splitDraftAt(
                          drafts,
                          index,
                          cursors.current[index] ?? 0,
                        ),
                      )
                    }
                  />
                  {index === 0 ? null : (
                    <Button
                      title="Join with the one above"
                      ariaLabel={`Join ${name} with the one above`}
                      variant="tertiary"
                      size="small"
                      onClick={() => change(joinWithPrevious(drafts, index))}
                    />
                  )}
                  <Button
                    title="Leave out"
                    ariaLabel={`Leave out ${name}`}
                    variant="tertiary"
                    size="small"
                    onClick={() =>
                      change(drafts.filter((_, position) => position !== index))
                    }
                  />
                </StyledActions>
              </StyledRowCopy>
            </StyledRow>
          );
        })}
      </StyledRows>
      <StyledActions>
        <Button
          title={`Keep these ${drafts.length} comments`}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={isAdding || drafts.length === 0}
          onClick={() => void add()}
        />
        <Button
          title="Back to the text"
          variant="tertiary"
          size="small"
          onClick={() => setDrafts(null)}
        />
      </StyledActions>
    </>
  );
};
