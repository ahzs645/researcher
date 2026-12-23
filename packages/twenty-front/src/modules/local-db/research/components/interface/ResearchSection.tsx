import { styled } from '@linaria/react';
import { type ReactNode, useId } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { themeCssVariables } from 'twenty-ui/theme-constants';

type ResearchSectionProps = {
  title: string;
  // One short line for a term that is not obvious.
  hint?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
};

const StyledSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
  min-width: 0;

  & + & {
    border-top: 1px solid ${themeCssVariables.border.color.light};
    padding-top: ${themeCssVariables.spacing[4]};
  }
`;

const StyledHead = styled.div`
  align-items: flex-start;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[4]};
  justify-content: space-between;
`;

const StyledCopy = styled.div`
  display: flex;
  flex: 1 1 260px;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
  min-width: 0;
`;

const StyledTitle = styled.h2`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.lg};
  font-weight: ${themeCssVariables.font.weight.semiBold};
  margin: 0;
`;

const StyledHint = styled.p`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};
  line-height: 1.5;
  margin: 0;
  max-width: 75ch;
`;

const StyledActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

export const ResearchSection = ({
  title,
  hint,
  actions,
  children,
}: ResearchSectionProps) => {
  const titleId = useId();
  return (
    <StyledSection aria-labelledby={titleId}>
      <StyledHead>
        <StyledCopy>
          <StyledTitle id={titleId}>{title}</StyledTitle>
          {isDefined(hint) ? <StyledHint>{hint}</StyledHint> : null}
        </StyledCopy>
        {isDefined(actions) ? <StyledActions>{actions}</StyledActions> : null}
      </StyledHead>
      {children}
    </StyledSection>
  );
};
