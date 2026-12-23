import { styled } from '@linaria/react';
import { MOBILE_VIEWPORT, themeCssVariables } from 'twenty-ui/theme-constants';

// The buttons for a whole screen or form, the main one first. On a phone they
// stand two by two, and with an odd number the main one takes the first row.
// One whose words do not fit in half a row takes a row to itself.
export const StyledResearchActionBar = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};

  @media (max-width: ${MOBILE_VIEWPORT}px) {
    & > * {
      flex: 1 1 calc(50% - ${themeCssVariables.spacing[2]});
      min-width: fit-content;
    }

    & > :first-child:nth-last-child(odd) {
      flex-basis: 100%;
    }

    & button:not([role^='menuitem']) {
      justify-content: center;
      width: 100%;
    }
  }
`;
