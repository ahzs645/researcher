import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

export const StyledInlineAnchor = styled.span`
  display: inline-block;
  position: relative;
`;

// Quieter than a citation: a paper can have a number in every sentence.
export const StyledPaperChip = styled.button<{ isWarning?: boolean }>`
  background: ${({ isWarning }) =>
    isWarning
      ? themeCssVariables.color.red3
      : themeCssVariables.background.transparent.light};
  border: 0;
  border-bottom: 1px dotted
    ${({ isWarning }) =>
      isWarning
        ? themeCssVariables.color.red9
        : themeCssVariables.font.color.tertiary};
  border-radius: ${themeCssVariables.border.radius.xs};
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  font: inherit;
  line-height: 1.35;
  padding: 0 2px;

  &:focus-visible {
    outline: 2px solid ${themeCssVariables.color.blue};
  }
`;

export const StyledOptionMark = styled.button<{ isWarning?: boolean }>`
  background: ${({ isWarning }) =>
    isWarning
      ? themeCssVariables.color.red3
      : themeCssVariables.background.transparent.medium};
  border: 1px solid
    ${({ isWarning }) =>
      isWarning
        ? themeCssVariables.color.red9
        : themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  font: inherit;
  font-size: ${themeCssVariables.font.size.xs};
  font-style: normal;
  font-weight: ${themeCssVariables.font.weight.regular};
  line-height: 1.5;
  margin: 0 1px;
  max-width: 100%;
  overflow: hidden;
  padding: 0 ${themeCssVariables.spacing[1]};
  text-overflow: ellipsis;
  vertical-align: baseline;

  &:focus-visible {
    outline: 2px solid ${themeCssVariables.color.blue};
  }
`;
