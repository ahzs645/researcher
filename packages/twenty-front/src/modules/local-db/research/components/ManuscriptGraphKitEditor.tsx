import { styled } from '@linaria/react';
import { lazy, Suspense } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type FigureStyle } from '@/local-db/research/manuscript/manuscriptFigureStyle';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';

export type ManuscriptGraphKitEditorProps = {
  // The stored spec, or an empty string to start a new chart.
  source: string;
  style: JournalStyle;
  fileName: string;
  applyLabel: string;
  onApply: (source: string) => void;
  // Called with the chart as it opened, and again on every change.
  onDraftChange?: (source: string) => void;
  // Absent where the paper's shared style cannot be changed, as in the form
  // that adds a figure.
  onFigureStyleChange?: (figureStyle: FigureStyle | null) => void;
};

// The chart code is only downloaded once someone opens a chart.
const ManuscriptGraphKitChartEditor = lazy(() =>
  import('@/local-db/research/components/ManuscriptGraphKitChartEditor').then(
    (module) => ({ default: module.ManuscriptGraphKitChartEditor }),
  ),
);

// The --gk-… properties are the chart editor's own; what is not set here follows
// the text colour of the panel, in the light and in the dark theme.
const StyledPanel = styled.div`
  --gk-accent: ${themeCssVariables.accent.accent9};
  --gk-field: ${themeCssVariables.background.primary};
  --gk-font-size: ${themeCssVariables.font.size.md};
  --gk-muted: ${themeCssVariables.font.color.secondary};
  --gk-radius: ${themeCssVariables.border.radius.sm};
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.sm};
  min-width: 0;
  padding: ${themeCssVariables.spacing[3]};
`;

export const ManuscriptGraphKitEditor = ({
  source,
  style,
  fileName,
  applyLabel,
  onApply,
  onDraftChange,
  onFigureStyleChange,
}: ManuscriptGraphKitEditorProps) => (
  <StyledPanel>
    <Suspense fallback="Opening the chart…">
      <ManuscriptGraphKitChartEditor
        source={source}
        style={style}
        fileName={fileName}
        applyLabel={applyLabel}
        onApply={onApply}
        onDraftChange={onDraftChange}
        onFigureStyleChange={onFigureStyleChange}
      />
    </Suspense>
  </StyledPanel>
);
