import { type ChartSeries } from './chartSeries';
import { type ChartTools } from './drawLinkedChart';
import { type FitQuantity, type ValueResult } from './namedValueTypes';

// The parts of GraphKit that linked data need, loaded when they are.

export type FitReader = (
  series: ChartSeries,
  quantity: FitQuantity,
) => { value: ValueResult } | { problem: string };

export type LinkedDataTools = ChartTools & { readFit: FitReader };

export const loadLinkedDataTools = async (): Promise<LinkedDataTools> => {
  const [
    { parseTime, seriesFit },
    { drawGraphKitFigure, readGraphKitSource, writeGraphKitSource },
  ] = await Promise.all([
    import('@ahzs645/graph-kit/report'),
    import('@/local-db/research/manuscript/manuscriptGraphKit'),
  ]);
  return {
    parseTime,
    normalize: (source) => {
      const figure = readGraphKitSource(source);
      // Some charts are read and still cannot be drawn, such as one whose data
      // lie outside its limits. That has to be known before anything is saved.
      drawGraphKitFigure(figure, null);
      return writeGraphKitSource(figure);
    },
    // GraphKit's own numbers, the ones the chart prints in its box.
    readFit: (series, quantity) => {
      if (series.fit === undefined) {
        return { problem: 'The series has no fitted line.' };
      }
      try {
        const fit = seriesFit(series as Parameters<typeof seriesFit>[0]);
        switch (quantity) {
          case 'SLOPE':
            return { value: fit.slope };
          case 'INTERCEPT':
            return { value: fit.intercept };
          case 'R2':
            return Number.isFinite(fit.r2)
              ? { value: fit.r2 }
              : { problem: 'The fit has no R².' };
          case 'N':
            return { value: fit.n };
          case 'RMSE':
            return { value: fit.rmse };
        }
        if (fit.ci === null) {
          return {
            problem:
              'A 95% interval is worked out for 8 to 50,000 points only.',
          };
        }
        const [low, high] = quantity.startsWith('SLOPE')
          ? fit.ci.slope
          : fit.ci.intercept;
        return {
          value: quantity.endsWith('INTERVAL')
            ? [low, high]
            : quantity.endsWith('LOW')
              ? low
              : high,
        };
      } catch (error) {
        return {
          problem:
            error instanceof Error
              ? error.message.replace(/^GraphKit: /, '')
              : 'The line could not be fitted.',
        };
      }
    },
  };
};
