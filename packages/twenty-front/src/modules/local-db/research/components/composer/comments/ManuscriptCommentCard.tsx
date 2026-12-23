import { styled } from '@linaria/react';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { describeFileDate } from '@/local-db/research/components/composer/word-review/wordReviewLabels';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { type CommentRecord } from '@/local-db/research/word-review/comments/commentFields';

import { ManuscriptCommentForm } from './ManuscriptCommentForm';
import { type CommentThread, readableQuote } from './paperCommentThreads';

type ManuscriptCommentCardProps = {
  thread: CommentThread;
  showsPlace: boolean;
  onShow: () => void;
  onReply: (body: string, authorName: string) => Promise<boolean>;
  onResolve: (isResolved: boolean) => void;
  onDelete: (comment: CommentRecord) => void;
};

const StyledCard = styled.article`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
  padding: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[3]};
`;

const StyledQuote = styled.button`
  background: ${themeCssVariables.background.secondary};
  border: none;
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  font: inherit;
  font-size: ${themeCssVariables.font.size.xs};
  line-height: 1.5;
  overflow-wrap: anywhere;
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
  text-align: left;

  &:hover {
    color: ${themeCssVariables.font.color.primary};
  }
`;

const StyledMeta = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};

  & strong {
    color: ${themeCssVariables.font.color.primary};
    font-weight: ${themeCssVariables.font.weight.medium};
  }
`;

const StyledBody = styled.p`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.sm};
  line-height: 1.5;
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
`;

const StyledReplies = styled.ul`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  list-style: none;
  margin: 0;
  padding: 0 0 0 ${themeCssVariables.spacing[3]};
`;

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[1]};
`;

type RemarkProps = { comment: CommentRecord };

const Remark = ({ comment }: RemarkProps) => (
  <>
    <StyledMeta>
      <strong>{comment.authorName?.trim() || 'Someone without a name'}</strong>{' '}
      {describeFileDate(comment.writtenAt)}
    </StyledMeta>
    <StyledBody>{comment.body}</StyledBody>
  </>
);

export const ManuscriptCommentCard = ({
  thread,
  showsPlace,
  onShow,
  onReply,
  onResolve,
  onDelete,
}: ManuscriptCommentCardProps) => {
  const { text } = usePaperData();
  const [isReplying, setIsReplying] = useState(false);
  const { comment, isLost, placeLabel, replies } = thread;
  const quote = readableQuote(comment.quote, text.states);
  const isResolved = comment.isResolved === true;

  return (
    <StyledCard aria-label={`Comment by ${comment.authorName ?? 'someone'}`}>
      {showsPlace ? <StyledMeta>{placeLabel}</StyledMeta> : null}
      {quote.length > 0 ? (
        <StyledQuote type="button" title="Show in the text" onClick={onShow}>
          {quote}
        </StyledQuote>
      ) : null}
      {isLost ? (
        <StyledMeta>These words are no longer in the text.</StyledMeta>
      ) : null}
      <Remark comment={comment} />
      {replies.length > 0 ? (
        <StyledReplies aria-label="Replies">
          {replies.map((reply) => (
            <li key={reply.id}>
              <Remark comment={reply} />
            </li>
          ))}
        </StyledReplies>
      ) : null}
      {isReplying ? (
        <ManuscriptCommentForm
          label="Your reply"
          submitLabel="Reply"
          onCancel={() => setIsReplying(false)}
          onSubmit={async (body, authorName) => {
            const isSaved = await onReply(body, authorName);
            if (isSaved) setIsReplying(false);
            return isSaved;
          }}
        />
      ) : (
        <StyledActions>
          <Button
            title="Reply"
            variant="tertiary"
            size="small"
            onClick={() => setIsReplying(true)}
          />
          <Button
            title={isResolved ? 'Reopen' : 'Resolve'}
            variant="tertiary"
            size="small"
            onClick={() => onResolve(!isResolved)}
          />
          <Button
            title="Delete"
            variant="tertiary"
            size="small"
            onClick={() => onDelete(comment)}
          />
        </StyledActions>
      )}
    </StyledCard>
  );
};
