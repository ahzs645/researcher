import { styled } from '@linaria/react';
import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { isDefined } from 'twenty-shared/utils';
import { IconChevronLeft } from 'twenty-ui/display';
import { MOBILE_VIEWPORT, themeCssVariables } from 'twenty-ui/theme-constants';

type ResearchPageHeaderProps = {
  title: string;
  // Where the reader came from, shown above the title.
  back?: { title: string; to: string };
  // Saved, backed up, and other things that are read rather than pressed.
  status?: ReactNode;
  // Beside the title at every width, so at most two short ones.
  actions?: ReactNode;
};

const StyledHeader = styled.header`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
`;

const StyledRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[4]};
  justify-content: space-between;
  min-height: 28px;
`;

const StyledTitleRow = styled(StyledRow)`
  align-items: flex-start;
  flex-wrap: nowrap;
  gap: ${themeCssVariables.spacing[3]};
`;

const StyledBack = styled(Link)`
  align-items: center;
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.secondary};
  display: inline-flex;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[1]};
  min-height: 24px;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
`;

const StyledTitle = styled.h1`
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  color: ${themeCssVariables.font.color.primary};
  display: -webkit-box;
  font-size: ${themeCssVariables.font.size.xl};
  font-weight: ${themeCssVariables.font.weight.semiBold};
  line-height: 1.3;
  margin: 0;
  min-width: 0;
  overflow: hidden;
  overflow-wrap: anywhere;
  /* The first line stands level with the buttons beside it. */
  padding-top: ${themeCssVariables.spacing[1]};

  @media (max-width: ${MOBILE_VIEWPORT}px) {
    font-size: ${themeCssVariables.font.size.lg};
  }
`;

const StyledGroup = styled.div`
  align-items: center;
  display: flex;
  flex-shrink: 0;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  max-width: 100%;
`;

export const ResearchPageHeader = ({
  title,
  back,
  status,
  actions,
}: ResearchPageHeaderProps) => (
  <StyledHeader>
    {isDefined(back) || isDefined(status) ? (
      <StyledRow>
        {isDefined(back) ? (
          <StyledBack to={back.to}>
            <IconChevronLeft size={14} aria-hidden />
            {back.title}
          </StyledBack>
        ) : (
          <span />
        )}
        {isDefined(status) ? <StyledGroup>{status}</StyledGroup> : null}
      </StyledRow>
    ) : null}
    <StyledTitleRow>
      <StyledTitle title={title}>{title}</StyledTitle>
      {isDefined(actions) ? <StyledGroup>{actions}</StyledGroup> : null}
    </StyledTitleRow>
  </StyledHeader>
);
