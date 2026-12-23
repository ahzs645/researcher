import { styled } from '@linaria/react';
import { type ReactNode } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchSurface } from '@/local-db/research/components/interface/ResearchSurface';
import { BaseThemeProvider } from '@/ui/theme/components/BaseThemeProvider';

const StyledMain = styled.main`
  align-items: center;
  background: ${themeCssVariables.background.tertiary};
  box-sizing: border-box;
  display: flex;
  justify-content: center;
  min-height: 100vh;
  padding: ${themeCssVariables.spacing[6]};
`;

const StyledCard = styled.section`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  font-family: ${themeCssVariables.font.family};
  font-size: ${themeCssVariables.font.size.md};
  gap: ${themeCssVariables.spacing[4]};
  line-height: 1.5;
  max-width: 520px;
  padding: ${themeCssVariables.spacing[8]};
  width: 100%;

  & h1 {
    font-size: ${themeCssVariables.font.size.xl};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin: 0;
  }

  & p,
  & ul {
    margin: 0;
  }

  & ul {
    padding-left: ${themeCssVariables.spacing[5]};
  }
`;

// A page of its own, for when the app itself has not started.
export const BridgePageCard = ({ children }: { children: ReactNode }) => (
  <BaseThemeProvider>
    <ResearchSurface>
      <StyledMain>
        <StyledCard>{children}</StyledCard>
      </StyledMain>
    </ResearchSurface>
  </BaseThemeProvider>
);
