import { openFigure } from '@ahzs645/graph-kit/editor';
import {
  checkFigure,
  type CheckOptions,
  type Figure,
  type Finding,
  gridLimits,
  panelGrid,
  type GridPanel,
  type Publication,
  publicationFor,
  publicationTarget,
  publicationValue,
  renderChartSvg,
} from '@ahzs645/graph-kit/report';

import {
  FIGURE_STYLE_KEYS,
  type FigureStyle,
  journalFigureRules,
  journalFigureWidths,
} from './manuscriptFigureStyle';
import { type JournalStyle } from './manuscriptTypes';

// GraphKit figures and the paper's shared figure style. Imported on demand:
// a paper without a GraphKit figure never loads the chart code.

const withPublication = (figure: Figure, publication: Publication): Figure => {
  const { publication: _previous, ...rest } = figure;
  return (
    Object.keys(publication).length === 0 ? rest : { ...rest, publication }
  ) as Figure;
};

// What the figure looks like in this paper: the shared style underneath, the
// figure's own settings on top.
export const withFigureStyle = (
  figure: Figure,
  figureStyle: FigureStyle | null,
): Figure => {
  if (figureStyle === null) return figure;
  return withPublication(figure, {
    ...publicationFor(publicationTarget(figure), figureStyle),
    ...figure.publication,
  });
};

// The other way round, for saving a figure edited as it looks in the paper.
// Settings that match the shared style are dropped, so the figure keeps
// following it, and one the author put back to GraphKit's default is written
// out, because leaving it unset would mean the shared style again.
export const withoutFigureStyle = (
  figure: Figure,
  figureStyle: FigureStyle | null,
): Figure => {
  if (figureStyle === null || figure.publication === undefined) return figure;
  const shared = publicationFor(publicationTarget(figure), figureStyle);
  const publication: Publication = { ...figure.publication };
  for (const key of FIGURE_STYLE_KEYS) {
    if (shared[key] === undefined) continue;
    const own = publicationValue(figure.publication, key);
    if (own === shared[key]) {
      delete publication[key];
    } else if (publication[key] === undefined && own !== null) {
      Object.assign(publication, { [key]: own });
    }
  }
  return withPublication(figure, publication);
};

// Reads a stored source: the figure's JSON, or the named chart file GraphKit's
// editor saves. Throws GraphKit's own message for anything else.
export const readGraphKitSource = (source: string): Figure =>
  openFigure(source) as Figure;

export const writeGraphKitSource = (figure: Figure): string =>
  JSON.stringify(figure);

export const drawGraphKitFigure = (
  figure: Figure,
  figureStyle: FigureStyle | null,
): string => {
  try {
    return renderChartSvg(withFigureStyle(figure, figureStyle));
  } catch (error) {
    // A shared width can be too narrow for one crowded figure. It is drawn in
    // its own settings then, so the paper never loses a picture over it.
    if (figureStyle === null) throw error;
    return renderChartSvg(figure);
  }
};

// The journal's limits, as GraphKit's figure check takes them.
export const figureCheckOptions = (style: JournalStyle): CheckOptions => {
  const rules = journalFigureRules(style);
  const widths = journalFigureWidths(style);
  return {
    ...(rules.minimumFontPt === undefined
      ? {}
      : { minFontPt: rules.minimumFontPt }),
    ...(rules.minimumLinePt === undefined
      ? {}
      : { minLinePt: rules.minimumLinePt }),
    ...(widths === null
      ? {}
      : { widthsMm: [widths.oneColumnMm, widths.twoColumnsMm] }),
  };
};

// What the check finds in a figure as it looks in the paper.
export const checkGraphKitFigure = (
  source: string,
  figureStyle: FigureStyle | null,
  style: JournalStyle,
): Finding[] => {
  const figure = readGraphKitSource(source);
  const options = figureCheckOptions(style);
  try {
    return checkFigure(withFigureStyle(figure, figureStyle), options);
  } catch (error) {
    // Drawn in its own settings, as drawGraphKitFigure does.
    if (figureStyle === null) throw error;
    return checkFigure(figure, options);
  }
};

export const graphKitPanelCount = (figure: Figure): number =>
  figure.kind === 'grid' ? figure.panels.length : 1;

// Charts of the paper as the panels of one figure, in the order given. Each
// keeps its data and its own settings; the size and type come from the figure
// and the paper's shared style. A grid among them adds its panels.
export const combineGraphKitFigures = (
  figures: Figure[],
  columns: number,
  style: JournalStyle,
): Figure => {
  const panels = figures.flatMap((figure): GridPanel[] =>
    figure.kind === 'grid' ? [...figure.panels] : [{ figure }],
  );
  const plain = panels.map(({ figure }) => figure);
  if (plain.length > gridLimits.panels) {
    throw new Error(`A figure holds up to ${gridLimits.panels} panels.`);
  }
  const widths = journalFigureWidths(style);
  const count = Math.min(columns, plain.length);
  const grid = panelGrid(plain, {
    columns: count,
    // Plots of different shapes in one row look best at one height.
    ...(count > 1 && plain.length <= count ? { widths: 'match' } : {}),
    publication: {
      preset: 'journal',
      ...(widths === null
        ? {}
        : { widthMm: count > 1 ? widths.twoColumnsMm : widths.oneColumnMm }),
    },
  });
  return {
    ...grid,
    panels: grid.panels.map((panel, index) => {
      const { title } = panels[index];
      return title === undefined ? panel : { ...panel, title };
    }),
  };
};
