import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type ReviewEntry } from './wordReviewEntries';
import { describeAuthor, describeFileDate } from './wordReviewLabels';

const StyledRemark = styled.p`
  background: ${themeCssVariables.background.secondary};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.md};
  line-height: 1.5;
  margin: 0;
  overflow-wrap: anywhere;
  padding: ${themeCssVariables.spacing[2]};
  white-space: pre-wrap;
`;

const StyledReplies = styled.ul`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  list-style: none;
  margin: 0;
  padding: 0 0 0 ${themeCssVariables.spacing[4]};
`;

const StyledReplyAuthor = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
`;

export const WordReviewCommentThread = ({ entry }: { entry: ReviewEntry }) => (
  <>
    <StyledRemark>{entry.item.comment?.text}</StyledRemark>
    {entry.replies.length > 0 ? (
      <StyledReplies aria-label="Replies">
        {entry.replies.map((reply) => (
          <li key={reply.id}>
            <StyledReplyAuthor>
              {describeAuthor(reply)} · {describeFileDate(reply.date)}
            </StyledReplyAuthor>
            <StyledRemark>{reply.comment?.text}</StyledRemark>
          </li>
        ))}
      </StyledReplies>
    ) : null}
  </>
);
