import { isNonEmptyString } from '@sniptt/guards';

import { isGraphKitSource } from './manuscriptDiagram';
import { parseFigureStyle } from './manuscriptFigureStyle';
import { resolveFigureImage } from './manuscriptImages';
import { type SubmissionCheck } from './manuscriptSubmission';
import { type JournalStyle, type NumberedFigure } from './manuscriptTypes';

// The figure check of every chart in the paper, as lines of its readiness list.

// A figure with a stored image prints that image, not its chart.
const isPrintedChart = (figure: NumberedFigure): boolean =>
  isNonEmptyString(figure.diagramSource) &&
  isGraphKitSource(figure.diagramSource) &&
  resolveFigureImage(figure).kind === 'none';

export const checkManuscriptFigures = async (
  figures: NumberedFigure[],
  style: JournalStyle,
): Promise<SubmissionCheck[]> => {
  const charts = figures.filter(isPrintedChart);
  // A paper without a chart never loads the chart code.
  if (charts.length === 0) return [];
  const { checkGraphKitFigure } = await import('./manuscriptGraphKit');
  const figureStyle = parseFigureStyle(style.figureStyle);

  const checks = charts.flatMap((figure): SubmissionCheck[] => {
    const about = (
      name: string,
      detail: string,
      severity: SubmissionCheck['severity'],
      panel?: string,
    ): SubmissionCheck => ({
      id: `figure-check-${figure.id}-${name}`,
      label: panel === undefined ? figure.label : `${figure.label} ${panel}`,
      detail,
      severity,
      target: 'figures',
    });
    try {
      const findings = checkGraphKitFigure(
        figure.diagramSource ?? '',
        figureStyle,
        style,
      );
      const advice = findings.filter(({ level }) => level === 'advice');
      return [
        ...findings
          .filter(({ level }) => level === 'problem')
          .map(({ rule, message, panel }, index) =>
            about(
              `${rule}-${index}`,
              message,
              // Made-up data must not reach a journal.
              rule === 'example' ? 'ERROR' : 'WARNING',
              panel,
            ),
          ),
        ...(advice.length > 0
          ? [
              about(
                'advice',
                `To consider: ${advice
                  .map(({ message, panel }) =>
                    panel === undefined ? message : `${panel} ${message}`,
                  )
                  .join(' ')}`,
                'WARNING',
              ),
            ]
          : []),
      ];
    } catch (error) {
      return [
        about(
          'not-drawn',
          `This chart cannot be drawn. ${error instanceof Error ? error.message : String(error)}`,
          'ERROR',
        ),
      ];
    }
  });

  return checks.length > 0
    ? checks
    : [
        {
          id: 'figure-check',
          label: 'Figure check',
          detail: `${charts.length} chart(s) checked for print, nothing found`,
          severity: 'READY',
          target: 'figures',
        },
      ];
};
