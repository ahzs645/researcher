import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type ReceivedFile } from '@/local-db/research/word-review/wordReviewTypes';

import { isNotice, type ReviewEntry } from './wordReviewEntries';

type WordReviewSummaryProps = { file: ReceivedFile; entries: ReviewEntry[] };

const StyledSummary = styled.div`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[1]};
  line-height: 1.5;

  & p {
    margin: 0;
  }
`;

const StyledWarning = styled.p`
  color: ${themeCssVariables.color.orange};
`;

const BASIS: Record<ReceivedFile['basis'], string | undefined> = {
  SENT_COPY: undefined,
  SAVE_POINT:
    'The copy that was sent is not in this workspace, so the file is compared with the save point it was made from.',
  CURRENT_PAPER:
    'The file does not say which version it was made from, so it is compared with your paper as it is now. Your own edits since then show up as differences too: look at each before you accept it.',
};

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

export const WordReviewSummary = ({
  file,
  entries,
}: WordReviewSummaryProps) => {
  const comments = entries.filter(({ item }) => item.kind === 'COMMENT').length;
  const changes = entries.filter(
    (entry) => entry.item.kind !== 'COMMENT' && !isNotice(entry),
  );
  const untracked = changes.filter(({ item }) => !item.isTracked).length;
  const conflicts = entries.filter(
    ({ decision, standing }) =>
      standing === 'CONFLICT' && decision === undefined,
  ).length;
  const basis = BASIS[file.basis];
  return (
    <StyledSummary>
      {entries.length === 0 ? (
        <p>
          Nothing in this file differs from what was sent, and it has no
          comments.
        </p>
      ) : (
        <p>
          {plural(changes.length, 'change', 'changes')} and{' '}
          {plural(comments, 'comment', 'comments')}.{' '}
          {untracked === 0
            ? null
            : `${plural(untracked, 'change was', 'changes were')} made without Track Changes and found by comparing. `}
          Your paper stays as it is until you put the accepted changes in.
        </p>
      )}
      {basis === undefined ? null : <StyledWarning>{basis}</StyledWarning>}
      {conflicts === 0 ? null : (
        <StyledWarning>
          {plural(conflicts, 'place was', 'places were')} changed by both of
          you.
        </StyledWarning>
      )}
    </StyledSummary>
  );
};
