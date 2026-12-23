import { styled } from '@linaria/react';
import { type ReactNode } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  RESEARCH_LINK_COLOR,
  RESEARCH_SURFACE_COLORS,
} from '@/local-db/research/components/interface/researchSurfaceColors';

const StyledSurface = styled.div`
  --t-border-color-danger: ${RESEARCH_SURFACE_COLORS[
    '--t-border-color-danger'
  ]};
  --t-border-color-light: ${RESEARCH_SURFACE_COLORS['--t-border-color-light']};
  --t-border-color-medium: ${RESEARCH_SURFACE_COLORS[
    '--t-border-color-medium'
  ]};
  --t-border-color-strong: ${RESEARCH_SURFACE_COLORS[
    '--t-border-color-strong'
  ]};
  --t-color-green: ${RESEARCH_SURFACE_COLORS['--t-color-green']};
  --t-color-orange: ${RESEARCH_SURFACE_COLORS['--t-color-orange']};
  --t-color-purple: ${RESEARCH_SURFACE_COLORS['--t-color-purple']};
  --t-color-red: ${RESEARCH_SURFACE_COLORS['--t-color-red']};
  --t-color-turquoise: ${RESEARCH_SURFACE_COLORS['--t-color-turquoise']};
  --t-font-color-danger: ${RESEARCH_SURFACE_COLORS['--t-font-color-danger']};
  --t-font-color-extra-light: ${RESEARCH_SURFACE_COLORS[
    '--t-font-color-extra-light'
  ]};
  --t-font-color-light: ${RESEARCH_SURFACE_COLORS['--t-font-color-light']};
  --t-font-color-tertiary: ${RESEARCH_SURFACE_COLORS[
    '--t-font-color-tertiary'
  ]};
  /* The smallest size becomes 12px instead of 11px. */
  --t-font-size-xs: 0.9231rem;
  --t-font-size-xxs: 0.9231rem;
  --t-tag-text-green: ${RESEARCH_SURFACE_COLORS['--t-tag-text-green']};

  color: ${themeCssVariables.font.color.primary};
  display: contents;

  /* Checkboxes, date fields and lists that the browser draws. */
  .light & {
    color-scheme: light;
  }

  .dark & {
    color-scheme: dark;
  }

  /* Twenty's secondary button takes its edge from this background colour, which
     its wrapper resolves. */
  & [style*='--btn-border-color']:has(> :not(:disabled)) {
    --t-background-transparent-medium: ${RESEARCH_SURFACE_COLORS[
      '--t-border-color-medium'
    ]};
  }

  /* Twenty's small button, for a finger. */
  @media (pointer: coarse) {
    & [style*='--btn-border-color'] > * {
      min-height: 32px;
    }
  }

  & button:disabled {
    cursor: not-allowed;
  }

  /* Fields and buttons do not take over the page's font by themselves. Without
     specificity, a field with a font of its own keeps it. */
  :where(&) :where(button, input, select, textarea) {
    font-family: inherit;
  }

  & ::placeholder {
    color: ${RESEARCH_SURFACE_COLORS['--t-font-color-tertiary']};
    opacity: 1;
  }

  &
    :is(
      a,
      button,
      input,
      select,
      textarea,
      [role='button'],
      [tabindex='0']
    ):focus-visible {
    outline: 2px solid ${RESEARCH_LINK_COLOR};
    outline-offset: 2px;
  }
`;

// Wrap a research screen or dialog in this and everything inside gets readable
// text, visible edges and a visible focus ring. It adds no box of its own.
export const ResearchSurface = ({ children }: { children: ReactNode }) => (
  <StyledSurface>{children}</StyledSurface>
);
