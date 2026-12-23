import { styled } from '@linaria/react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type StoredReview } from '@/local-db/research/word-review/reviewStore';

import { isNotice } from './wordReviewEntries';

type WordReviewFileRowProps = {
  review: StoredReview;
  onOpen: () => void;
  onRemove: () => void;
};

const StyledRow = styled.li`
  align-items: center;
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[4]};
  justify-content: space-between;
  padding: ${themeCssVariables.spacing[3]} 0;
`;

const StyledFile = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  display: flex;
  flex: 1 1 220px;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.xs};
  gap: ${themeCssVariables.spacing[1]};
  min-width: 0;

  & strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: ${themeCssVariables.font.size.sm};
    font-weight: ${themeCssVariables.font.weight.medium};
    overflow-wrap: anywhere;
  }
`;

const StyledButtons = styled.div`
  align-items: center;
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
`;

const describe = ({ file, decisions }: StoredReview): string => {
  const states = Object.values(decisions);
  const count = file.items.filter((item) => !isNotice({ item })).length;
  const accepted = states.filter(({ state }) => state === 'ACCEPTED').length;
  const from = [
    ...new Set(file.items.flatMap(({ author }) => author?.trim() || [])),
  ];
  return [
    `Brought back ${new Date(file.receivedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`,
    ...(from.length > 0 ? [`from ${from.join(', ')}`] : []),
    count === 0 ? 'no changes' : `${states.length} of ${count} decided`,
    ...(accepted > 0 ? [`${accepted} accepted but not in the paper yet`] : []),
  ].join(' · ');
};

export const WordReviewFileRow = ({
  review,
  onOpen,
  onRemove,
}: WordReviewFileRowProps) => (
  <StyledRow>
    <StyledFile>
      <strong>{review.file.fileName}</strong>
      <span>{describe(review)}</span>
    </StyledFile>
    <StyledButtons>
      <Button
        title="Open"
        ariaLabel={`Open ${review.file.fileName}`}
        variant="secondary"
        size="medium"
        onClick={onOpen}
      />
      <Button
        title="Remove"
        ariaLabel={`Remove ${review.file.fileName} from this list`}
        variant="tertiary"
        size="small"
        onClick={onRemove}
      />
    </StyledButtons>
  </StyledRow>
);
