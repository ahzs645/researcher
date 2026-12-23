import { openFigure } from '@ahzs645/graph-kit/editor';
import {
  type Figure,
  type Publication,
  publicationFor,
  publicationTarget,
  publicationValue,
  readPublication,
  renderChartSvg,
} from '@ahzs645/graph-kit/report';

import { FIGURE_STYLE_KEYS, type FigureStyle } from './manuscriptFigureStyle';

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

// Whether GraphKit accepts every setting of a shared style.
export const isValidFigureStyle = (figureStyle: FigureStyle): boolean => {
  try {
    readPublication(figureStyle);
    return true;
  } catch {
    return false;
  }
};
