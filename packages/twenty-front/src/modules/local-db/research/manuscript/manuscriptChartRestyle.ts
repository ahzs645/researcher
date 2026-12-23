import {
  applyStyle,
  type ChartStyle,
  type NamedLook,
} from '@ahzs645/graph-kit/chart-style';

import { type FigureStyle } from './manuscriptFigureStyle';
import {
  drawGraphKitFigure,
  readGraphKitSource,
  withFigureStyle,
  withoutFigureStyle,
  writeGraphKitSource,
} from './manuscriptGraphKit';

export type RestyledChart =
  | { source: string; svg: string }
  | { source: null; reason: string };

// A chart of the paper in a style, as the chart editor would save it: the style
// goes on what the paper shows, and what the paper's shared style already says
// is left out again. Without a style it is the chart as it is.
export const restyleChart = (
  source: string,
  style: ChartStyle | null,
  options: {
    names: readonly NamedLook[];
    usesColors: boolean;
    figureStyle: FigureStyle | null;
  },
): RestyledChart => {
  const { names, usesColors, figureStyle } = options;
  try {
    const figure = readGraphKitSource(source);
    const restyled =
      style === null
        ? figure
        : withoutFigureStyle(
            applyStyle(withFigureStyle(figure, figureStyle), style, {
              names,
              colors: usesColors ? 'all' : 'none',
            }),
            figureStyle,
          );
    return {
      source: style === null ? source : writeGraphKitSource(restyled),
      svg: drawGraphKitFigure(restyled, figureStyle),
    };
  } catch (error) {
    return {
      source: null,
      reason: (error instanceof Error ? error.message : String(error)).replace(
        'GraphKit: ',
        '',
      ),
    };
  }
};
