import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { StyledHint } from '@/local-db/research/submission/components/submissionCardStyles';

const StyledNotes = styled.div`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.sm};

  & > ul {
    margin: ${themeCssVariables.spacing[1]} 0 0;
    padding-left: ${themeCssVariables.spacing[5]};
  }
`;

// What a version of the paper cannot vouch for, before its files are sent.
export const VersionNumberNotes = ({ notes }: { notes: string[] }) =>
  notes.length === 0 ? null : (
    <StyledNotes role="alert">
      <StyledHint>
        Check these numbers before you send anything. Each version prints the
        numbers stored with it, never those of today.
      </StyledHint>
      <ul>
        {notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </StyledNotes>
  );
