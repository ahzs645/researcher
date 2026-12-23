import { type Publication } from '@ahzs645/graph-kit/report';

import { type JournalStyle } from './manuscriptTypes';

// Printed size and house style for the paper's GraphKit figures.
//
// Two things are decided per paper rather than per figure: how wide the
// journal's columns are, and one look shared by every figure. The look is
// stored with the paper's other export overrides as JSON, and a figure's own
// settings win over it.

export const PRINT_DOTS_PER_INCH = 600;

export type JournalFigureWidths = {
  oneColumnMm: number;
  twoColumnsMm: number;
};

// The settings that make a set of figures look alike. What belongs to one
// figure (its shape, height, reference lines, panel label and direction) is
// left out, so a cross plot's 1:1 line never lands on a time series.
export const FIGURE_STYLE_KEYS = [
  'preset',
  'widthMm',
  'fontSizePt',
  'fontFamily',
  'lineWidthPt',
  'markerSizePt',
  'frame',
  'ticks',
  'minorTicks',
  'grid',
  'legend',
  'showTitle',
] as const satisfies ReadonlyArray<keyof Publication>;

export type FigureStyle = Pick<Publication, (typeof FIGURE_STYLE_KEYS)[number]>;

// Final artwork widths from each publisher's author guidelines, keyed by the
// citation style a journal template already names. A template's own widths win.
//   Copernicus: 8.3 cm and 12 cm in its LaTeX template
//   Elsevier: artwork sizing page · ACS: 3.33 in and 7 in
//   Nature: final artwork guide · IEEE: 3.5 in and 7.16 in
//   Springer: 84 mm and 174 mm for journals with two columns
const ELSEVIER: JournalFigureWidths = { oneColumnMm: 90, twoColumnsMm: 190 };
const SPRINGER: JournalFigureWidths = { oneColumnMm: 84, twoColumnsMm: 174 };
const FIGURE_WIDTHS_BY_CITATION_STYLE: Record<string, JournalFigureWidths> = {
  'air-quality-atmosphere-and-health': SPRINGER,
  'american-chemical-society': { oneColumnMm: 84.6, twoColumnsMm: 178 },
  'archives-of-environmental-contamination-and-toxicology': SPRINGER,
  'atmospheric-environment': ELSEVIER,
  'copernicus-publications': { oneColumnMm: 83, twoColumnsMm: 120 },
  'elsevier-harvard': ELSEVIER,
  'environmental-science-and-pollution-research': SPRINGER,
  ieee: { oneColumnMm: 88.9, twoColumnsMm: 181.9 },
  nature: { oneColumnMm: 89, twoColumnsMm: 183 },
  'springer-basic-author-date': SPRINGER,
};

const isPositive = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

// Null when neither the template nor its publisher says, so the editor offers
// no column widths instead of guessing them.
export const journalFigureWidths = (
  style: JournalStyle,
): JournalFigureWidths | null => {
  const published =
    FIGURE_WIDTHS_BY_CITATION_STYLE[style.citationStyleId?.trim() ?? ''];
  const oneColumnMm = isPositive(style.figureWidthOneColumnMm)
    ? style.figureWidthOneColumnMm
    : published?.oneColumnMm;
  const twoColumnsMm = isPositive(style.figureWidthTwoColumnsMm)
    ? style.figureWidthTwoColumnsMm
    : published?.twoColumnsMm;
  if (oneColumnMm === undefined || twoColumnsMm === undefined) return null;
  return { oneColumnMm, twoColumnsMm };
};

export type JournalFigureRules = {
  // The smallest text and the thinnest line that may be printed.
  minimumFontPt?: number;
  minimumLinePt?: number;
  // The resolution the publisher asks of line art sent as pixels.
  dotsPerInch?: number;
};

// What each publisher's guide says about lettering, lines and resolution. A
// rule that is not in the guide is left out, and the template's own win.
//   Copernicus: manuscript preparation page, 300 dpi, no font size given
//   Elsevier: artwork sizing page, 7 pt and 1000 dpi for line art; 0.25 pt
//     lines from its artwork questions
//   Springer: 8 to 12 pt lettering, 0.3 pt lines, 1200 dpi for line art
//   ACS: 4.5 pt and 0.5 pt · Nature: text of 5 to 7 pt
const ELSEVIER_RULES: JournalFigureRules = {
  minimumFontPt: 7,
  minimumLinePt: 0.25,
  dotsPerInch: 1000,
};
const SPRINGER_RULES: JournalFigureRules = {
  minimumFontPt: 8,
  minimumLinePt: 0.3,
  dotsPerInch: 1200,
};
const FIGURE_RULES_BY_CITATION_STYLE: Record<string, JournalFigureRules> = {
  'air-quality-atmosphere-and-health': SPRINGER_RULES,
  'american-chemical-society': { minimumFontPt: 4.5, minimumLinePt: 0.5 },
  'archives-of-environmental-contamination-and-toxicology': SPRINGER_RULES,
  'atmospheric-environment': ELSEVIER_RULES,
  'copernicus-publications': { dotsPerInch: 300 },
  'elsevier-harvard': ELSEVIER_RULES,
  'environmental-science-and-pollution-research': SPRINGER_RULES,
  nature: { minimumFontPt: 5 },
  'springer-basic-author-date': SPRINGER_RULES,
};

export const journalFigureRules = (style: JournalStyle): JournalFigureRules => {
  const published =
    FIGURE_RULES_BY_CITATION_STYLE[style.citationStyleId?.trim() ?? ''];
  return {
    ...published,
    ...(isPositive(style.figureMinimumFontPt)
      ? { minimumFontPt: style.figureMinimumFontPt }
      : {}),
    ...(isPositive(style.figureMinimumLinePt)
      ? { minimumLinePt: style.figureMinimumLinePt }
      : {}),
    ...(isPositive(style.figureDotsPerInch)
      ? { dotsPerInch: style.figureDotsPerInch }
      : {}),
  };
};

// Line art below 600 dpi shows its pixels in print, so a guide that allows less
// does not lower it.
export const figureDotsPerInch = (style: JournalStyle): number =>
  Math.max(PRINT_DOTS_PER_INCH, journalFigureRules(style).dotsPerInch ?? 0);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Keeps only the shared settings. Their values are checked by GraphKit when a
// figure is drawn, where the limits live.
export const pickFigureStyle = (publication: unknown): FigureStyle | null => {
  if (!isRecord(publication)) return null;
  const entries = FIGURE_STYLE_KEYS.filter(
    (key) => publication[key] !== undefined && publication[key] !== null,
  ).map((key) => [key, publication[key]]);
  return entries.length === 0
    ? null
    : (Object.fromEntries(entries) as FigureStyle);
};

export const parseFigureStyle = (
  serialized: string | null | undefined,
): FigureStyle | null => {
  if (typeof serialized !== 'string' || serialized.trim() === '') return null;
  try {
    return pickFigureStyle(JSON.parse(serialized));
  } catch {
    return null;
  }
};

const MILLIMETRES_PER_INCH = 25.4;
const CSS_PIXELS_PER_INCH = 96;

// The printed width a GraphKit figure was drawn for, which it writes on its
// root element. Null for any other artwork.
export const printedWidthMm = (svg: string): number | null => {
  const width = Number(
    /^<svg[^>]*\sdata-width-mm="([\d.]+)"/.exec(svg)?.[1] ?? Number.NaN,
  );
  return isPositive(width) ? width : null;
};

export const millimetresToPixels = (
  millimetres: number,
  dotsPerInch: number,
): number => Math.round((millimetres / MILLIMETRES_PER_INCH) * dotsPerInch);

// A printed width as a share of the page's text column, for exporters that
// place pictures by percentage. A figure wider than the column fills it.
export const printedWidthPercent = (
  widthMm: number,
  columnWidthPx: number,
): number =>
  Math.min(
    100,
    ((widthMm / MILLIMETRES_PER_INCH) * CSS_PIXELS_PER_INCH * 100) /
      columnWidthPx,
  );
