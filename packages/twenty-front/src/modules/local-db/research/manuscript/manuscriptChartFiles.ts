import { isNonEmptyString } from '@sniptt/guards';

import { type ManuscriptBundle } from './manuscriptAssembly';
import { isGraphKitSource } from './manuscriptDiagram';
import { manuscriptFigureFilePath } from './manuscriptFigureFiles';
import { figureDotsPerInch } from './manuscriptFigureStyle';
import { type JournalStyle } from './manuscriptTypes';

// Print files of each chart for a journal: the figure as a vector PDF with its
// fonts inside, and as a PNG that carries its resolution.

export type ChartPrintFiles = { pdf: Uint8Array; png: Uint8Array };

const CSS_PIXELS_PER_INCH = 96;
// The most a browser's canvas and GraphKit take.
const MAX_SIDE = 8192;
const MAX_PIXELS = 31_900_000;

// As fine as the journal asks, or as fine as the browser can draw it.
export const chartPngWidth = (
  widthInches: number,
  heightInches: number,
  dotsPerInch: number,
): number =>
  Math.floor(
    Math.min(
      widthInches * dotsPerInch,
      MAX_SIDE,
      (MAX_SIDE * widthInches) / heightInches,
      Math.sqrt((MAX_PIXELS * widthInches) / heightInches),
    ),
  );

export const chartPrintFiles = async (
  svg: string,
  style: JournalStyle,
): Promise<ChartPrintFiles> => {
  const [{ pngWithDpi, printedSize, svgToPdf }, { rasterizeSvg }, fonts] =
    await Promise.all([
      import('@ahzs645/graph-kit/report-export'),
      import('@ahzs645/graph-kit/report-browser'),
      import('./manuscriptFigureFonts').then(({ loadFigureFonts }) =>
        loadFigureFonts(),
      ),
    ]);
  const size = printedSize(svg);
  const [, width, height] =
    /^<svg[^>]*\swidth="([\d.]+)" height="([\d.]+)"/.exec(svg) ?? [];
  // A chart without a printed size is as large as it is on a screen.
  const widthInches =
    size === undefined
      ? Number(width) / CSS_PIXELS_PER_INCH
      : size.widthMm / 25.4;
  const heightInches = (widthInches * Number(height)) / Number(width);
  const pixels = chartPngWidth(
    widthInches,
    heightInches,
    figureDotsPerInch(style),
  );
  return {
    pdf: await svgToPdf(svg, { fonts }),
    png: pngWithDpi(await rasterizeSvg(svg, pixels), pixels / widthInches),
  };
};

// Adds the files to a package, in place of the picture made for Word. A chart
// that fails keeps that picture and is named in the result.
export const addChartPrintFiles = async (
  files: Record<string, Uint8Array>,
  bundle: ManuscriptBundle,
): Promise<string[]> => {
  const failed: string[] = [];
  for (const figure of bundle.numberedFigures) {
    if (
      !isNonEmptyString(figure.imageSvg) ||
      !isGraphKitSource(figure.diagramSource ?? '')
    ) {
      continue;
    }
    try {
      const { pdf, png } = await chartPrintFiles(figure.imageSvg, bundle.style);
      files[manuscriptFigureFilePath(figure, 'application/pdf')] = pdf;
      files[manuscriptFigureFilePath(figure, 'image/png')] = png;
    } catch (error) {
      failed.push(
        `${figure.label}: no vector PDF. ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  return failed;
};
