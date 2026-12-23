import { styled } from '@linaria/react';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchStatus } from '@/local-db/research/components/interface/ResearchStatus';
import { useRefreshCount } from '@/local-db/research/components/composer/hooks/useHeldRecord';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import { resolveSectionText } from '@/local-db/research/paper-text/resolvePaperText';
import { type PaperVersions } from '@/local-db/research/revisions/hooks/usePaperVersions';
import { useReplyExport } from '@/local-db/research/revisions/hooks/useReplyExport';
import { useReviewerComments } from '@/local-db/research/revisions/hooks/useReviewerComments';
import { useRevisedPaper } from '@/local-db/research/revisions/hooks/useRevisedPaper';
import { printReplies } from '@/local-db/research/revisions/replyDocument';
import {
  findReplyProblems,
  statusOf,
} from '@/local-db/research/revisions/reviewerComments';
import {
  roundTitle,
  type SubmissionRound,
} from '@/local-db/research/revisions/submissionRounds';
import {
  StyledActions,
  StyledCard,
  StyledCardTitle,
  StyledField,
  StyledHint,
  StyledRows,
  StyledSelect,
} from '@/local-db/research/submission/components/submissionCardStyles';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

import { ReviewerCommentRow } from './ReviewerCommentRow';
import { ReviewImport } from './ReviewImport';
import { VersionNumberNotes } from './VersionNumberNotes';

type ReviewsCardProps = {
  manuscriptId: string;
  title: string;
  authors: string;
  style: JournalStyle;
  rounds: SubmissionRound[];
  versions: PaperVersions;
};

const StyledProblems = styled.div`
  & > ul {
    color: ${themeCssVariables.font.color.primary};
    display: flex;
    flex-direction: column;
    gap: ${themeCssVariables.spacing[1]};
    margin: ${themeCssVariables.spacing[2]} 0 0;
    padding-left: ${themeCssVariables.spacing[5]};
  }
`;

export const ReviewsCard = ({
  manuscriptId,
  title,
  authors,
  style,
  rounds,
  versions,
}: ReviewsCardProps) => {
  const { enqueueErrorSnackBar } = useSnackBar();
  const { text: textContext } = usePaperData();
  const { flushPendingEdits } = useManuscriptSaveStatus();
  const { comments, addComments, updateComment, deleteComment } =
    useReviewerComments(manuscriptId);
  const [chosenRoundId, setChosenRoundId] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const refreshCount = useRefreshCount(comments.map(({ id }) => id));
  // The reviews that are being answered, or else the last submission.
  const round =
    rounds.find(({ id }) => id === chosenRoundId) ??
    rounds.findLast(({ id }) =>
      comments.some(({ submissionRoundId }) => submissionRoundId === id),
    ) ??
    rounds.at(-1);
  const { revised, isReading, read } = useRevisedPaper({
    style,
    sentVersionId: round?.savePointId ?? '',
    versions,
  });
  const { exportReply, isExporting } = useReplyExport({
    manuscriptId,
    title,
    authors,
    round,
    flushPendingEdits,
    readRevisedPaper: read,
  });

  if (round === undefined) {
    return (
      <StyledCard>
        <StyledCardTitle>Reply to the reviewers</StyledCardTitle>
        <StyledHint>
          Add the submission the reviews are about first. Its version is what
          your changes are compared with.
        </StyledHint>
      </StyledCard>
    );
  }

  const ofRound = comments.filter(
    ({ submissionRoundId }) => submissionRoundId === round.id,
  );
  const problems = findReplyProblems(
    printReplies(
      ofRound,
      revised?.print ?? ((text) => resolveSectionText(text, textContext).text),
    ),
    revised?.pages ?? null,
  );
  const isFinished = !problems.some(({ isBlocking }) => isBlocking);
  const count = (status: string) =>
    ofRound.filter((comment) => statusOf(comment) === status).length;
  const attempt = async (save: () => Promise<unknown>, message: string) => {
    try {
      await save();
      return true;
    } catch {
      enqueueErrorSnackBar({ message });
      return false;
    }
  };
  const isBusy = isReading || isExporting;

  return (
    <StyledCard>
      <StyledCardTitle>Reply to the reviewers</StyledCardTitle>
      <StyledHint>
        Reviews are confidential. They stay out of a paper’s ZIP unless you
        choose to add them, and are always part of the workspace backup.
      </StyledHint>
      {rounds.length > 1 ? (
        <StyledField>
          Reviews of
          <StyledSelect
            aria-label="Reviews of"
            value={round.id}
            onChange={(event) => {
              setChosenRoundId(event.target.value);
              setIsImporting(false);
            }}
          >
            {rounds.map((option, index) => (
              <option key={option.id} value={option.id}>
                {index + 1}. {roundTitle(option.journalName, option.stage)}
              </option>
            ))}
          </StyledSelect>
        </StyledField>
      ) : null}
      {ofRound.length === 0 ? null : (
        <StyledHint role="status">
          {count('OPEN')} open, {count('DRAFTED')} drafted, {count('DONE')} done
        </StyledHint>
      )}
      {isImporting || ofRound.length === 0 ? (
        <ReviewImport
          key={round.id}
          onAdd={(drafts) => addComments(round.id, drafts)}
          onClose={
            ofRound.length === 0 ? undefined : () => setIsImporting(false)
          }
        />
      ) : (
        <StyledActions>
          <Button
            title={isReading ? 'Reading the paper…' : 'Read the revised paper'}
            variant="secondary"
            size="medium"
            disabled={isBusy}
            onClick={() =>
              void attempt(read, 'The revised paper could not be read')
            }
          />
          <Button
            title="Add more reviews"
            variant="tertiary"
            size="small"
            onClick={() => setIsImporting(true)}
          />
          <StyledHint>
            {revised === null
              ? 'Finds what changed since the submission, and the line numbers.'
              : `${revised.changes.length} changes found. Read it again after you edit the paper.`}
          </StyledHint>
        </StyledActions>
      )}
      <VersionNumberNotes notes={revised?.numberNotes ?? []} />
      <StyledRows>
        {ofRound.map((comment) => (
          <ReviewerCommentRow
            key={`${comment.id}-${refreshCount}`}
            comment={comment}
            revised={revised}
            onUpdate={(update, source) =>
              attempt(
                () => updateComment(comment.id, update, source),
                'Could not save. Your text is still here.',
              )
            }
            onDelete={() =>
              void attempt(
                () => deleteComment(comment.id),
                'Could not remove the comment',
              )
            }
          />
        ))}
      </StyledRows>
      {ofRound.length === 0 ? null : (
        <>
          {problems.length === 0 ? null : (
            <StyledProblems>
              <ResearchStatus kind="problem">
                {problems.length} {problems.length === 1 ? 'point' : 'points'}{' '}
                to look at before you send the reply
              </ResearchStatus>
              <ul>
                {problems.map(({ commentId, label, detail }, index) => (
                  <li key={`${commentId}-${index}`}>
                    {label}: {detail}
                  </li>
                ))}
              </ul>
            </StyledProblems>
          )}
          <StyledActions>
            {(['Word', 'PDF'] as const).map((format) => (
              <Button
                key={format}
                title={`${isFinished ? 'Reply' : 'Draft'} as ${format}`}
                variant={
                  isFinished && format === 'Word' ? 'primary' : 'secondary'
                }
                accent={isFinished && format === 'Word' ? 'blue' : 'default'}
                size="medium"
                disabled={isBusy}
                onClick={() => void exportReply(format)}
              />
            ))}
            <StyledHint>
              {isFinished
                ? 'Line numbers are read from the paper again first.'
                : 'Until every comment is done, the file says that it is a draft.'}
            </StyledHint>
          </StyledActions>
        </>
      )}
    </StyledCard>
  );
};
