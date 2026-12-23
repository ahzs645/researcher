import { useEffect, useMemo, useState } from 'react';

import {
  findChartDrawingError,
  isChartWithPreview,
} from '@/local-db/research/manuscript/manuscriptChartPreview';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

// Papers imported earlier still hold a preview picture beside each chart. The
// chart counts, unless it cannot be drawn. The stored figure stays as it is:
// tidying it up would show in the history as a change nobody made.
export const useDrawnCharts = <TFigure extends FigureLike>(
  figures: TFigure[],
): TFigure[] => {
  const [canDrawBySource, setCanDrawBySource] = useState<
    ReadonlyMap<string, boolean>
  >(new Map());

  useEffect(() => {
    const unchecked = figures
      .filter(isChartWithPreview)
      .map(({ diagramSource }) => diagramSource ?? '')
      .filter((source) => !canDrawBySource.has(source));
    if (unchecked.length === 0) return;
    let isCurrent = true;
    const check = async () => {
      const results = new Map(canDrawBySource);
      for (const source of unchecked) {
        results.set(source, (await findChartDrawingError(source)) === null);
      }
      if (isCurrent) setCanDrawBySource(results);
    };
    void check();
    return () => {
      isCurrent = false;
    };
  }, [canDrawBySource, figures]);

  return useMemo(
    () =>
      figures.map((figure) => {
        if (
          !isChartWithPreview(figure) ||
          canDrawBySource.get(figure.diagramSource ?? '') !== true
        ) {
          return figure;
        }
        // Left out rather than emptied, so a form does not take the stored
        // picture for a change made in another tab.
        const { imageUrl: _preview, ...chart } = figure;
        return chart as TFigure;
      }),
    [canDrawBySource, figures],
  );
};
