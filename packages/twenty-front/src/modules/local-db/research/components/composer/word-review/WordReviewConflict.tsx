import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type ReviewConflict } from '@/local-db/research/word-review/reviewMerge';

type WordReviewConflictProps = { conflict: ReviewConflict; author: string };

const StyledVersions = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  grid-template-columns: 1fr 1fr;

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
  }
`;

const StyledVersion = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
  min-width: 0;
  padding: ${themeCssVariables.spacing[2]};

  & strong {
    color: ${themeCssVariables.font.color.secondary};
    font-size: ${themeCssVariables.font.size.xs};
    font-weight: ${themeCssVariables.font.weight.medium};
  }

  & p {
    color: ${themeCssVariables.font.color.primary};
    font-size: ${themeCssVariables.font.size.sm};
    line-height: 1.5;
    margin: 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
`;

const orNothing = (text: string): string =>
  text.trim().length === 0 ? '(nothing)' : text;

// Both sides changed the same words: the two versions, and what was sent.
export const WordReviewConflict = ({
  conflict,
  author,
}: WordReviewConflictProps) => (
  <StyledVersions>
    <StyledVersion>
      <strong>In your paper now</strong>
      <p>{orNothing(conflict.mine)}</p>
    </StyledVersion>
    <StyledVersion>
      <strong>From {author}</strong>
      <p>{orNothing(conflict.theirs)}</p>
    </StyledVersion>
  </StyledVersions>
);
