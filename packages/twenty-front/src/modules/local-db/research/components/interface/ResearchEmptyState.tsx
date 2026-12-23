import { styled } from '@linaria/react';
import { type ReactNode } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { themeCssVariables } from 'twenty-ui/theme-constants';

type ResearchEmptyStateProps = {
  title: string;
  // What to do first, in one or two sentences.
  children: ReactNode;
  actions?: ReactNode;
};

const StyledEmptyState = styled.div`
  align-items: flex-start;
  border: 1px dashed ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  padding: ${themeCssVariables.spacing[6]};
`;

const StyledTitle = styled.p`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.md};
  font-weight: ${themeCssVariables.font.weight.semiBold};
  margin: 0;
`;

const StyledText = styled.p`
  color: ${themeCssVariables.font.color.secondary};
  line-height: 1.5;
  margin: 0;
  max-width: 65ch;
`;

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

export const ResearchEmptyState = ({
  title,
  children,
  actions,
}: ResearchEmptyStateProps) => (
  <StyledEmptyState>
    <StyledTitle>{title}</StyledTitle>
    <StyledText>{children}</StyledText>
    {isDefined(actions) ? <StyledActions>{actions}</StyledActions> : null}
  </StyledEmptyState>
);
