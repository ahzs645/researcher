import { useEffect, useState } from 'react';

import { type ManuscriptChart } from '@/local-db/research/manuscript/manuscriptChartLibrary';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';

export type CombinedChart = {
  source: string;
  // Panels each chart brings, in order.
  panelCounts: number[];
  error: string;
};

const NOTHING: CombinedChart = { source: '', panelCounts: [], error: '' };

// Puts charts of the paper into one grid, with the chart code loaded on demand.
export const useCombinedChart = (
  charts: ManuscriptChart[],
  columns: number,
  style: JournalStyle,
): CombinedChart => {
  const [combined, setCombined] = useState(NOTHING);

  useEffect(() => {
    if (charts.length === 0) {
      setCombined(NOTHING);
      return;
    }
    let cancelled = false;
    void import('@/local-db/research/manuscript/manuscriptGraphKit')
      .then(
        ({
          combineGraphKitFigures,
          graphKitPanelCount,
          readGraphKitSource,
          writeGraphKitSource,
        }) => {
          const figures = charts.map(({ source }) =>
            readGraphKitSource(source),
          );
          return {
            source: writeGraphKitSource(
              combineGraphKitFigures(figures, columns, style),
            ),
            panelCounts: figures.map(graphKitPanelCount),
            error: '',
          };
        },
      )
      .catch((error: unknown) => ({ ...NOTHING, error: String(error) }))
      .then((next) => {
        if (!cancelled) setCombined(next);
      });
    return () => {
      cancelled = true;
    };
  }, [charts, columns, style]);

  return combined;
};
