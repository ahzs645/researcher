import { styled } from '@linaria/react';
import { type ReactNode } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { themeCssVariables } from 'twenty-ui/theme-constants';

type ResearchFormRowProps = {
  label: string;
  hint?: ReactNode;
  // The field itself, which the label then names.
  children: ReactNode;
};

const StyledRow = styled.label`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  font-weight: ${themeCssVariables.font.weight.semiBold};
  gap: ${themeCssVariables.spacing[1]};
  min-width: 0;
`;

const StyledHint = styled.span`
  color: ${themeCssVariables.font.color.secondary};
  font-weight: ${themeCssVariables.font.weight.regular};
`;

export const ResearchFormRow = ({
  label,
  hint,
  children,
}: ResearchFormRowProps) => (
  <StyledRow>
    {label}
    {children}
    {isDefined(hint) ? <StyledHint>{hint}</StyledHint> : null}
  </StyledRow>
);
