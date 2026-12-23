import { isNonEmptyString } from '@sniptt/guards';

import { isGraphKitSource } from './manuscriptDiagram';
import { portableImageSource } from './manuscriptPortableImport';

// Tools that build a paper put a picture of each chart next to its data, for
// readers that cannot draw it. Here the chart is drawn, so the picture only
// matters while the data cannot be read.

type ChartPreviewFields = {
  id?: unknown;
  name?: unknown;
  imageSource?: unknown;
  imageUrl?: unknown;
  diagramSource?: unknown;
};

export type KeptChartPicture = { figureName: string; reason: string };

// A picture the author uploaded over a chart, or linked, says so in its source.
export const isChartWithPreview = (figure: ChartPreviewFields): boolean =>
  isNonEmptyString(figure.imageUrl) &&
  isNonEmptyString(figure.diagramSource) &&
  isGraphKitSource(figure.diagramSource) &&
  figure.imageSource === 'DIAGRAM';

// Null when the chart can be drawn, else why it cannot.
export const findChartDrawingError = async (
  source: string,
): Promise<string | null> => {
  try {
    const { drawGraphKitFigure, readGraphKitSource } = await import(
      './manuscriptGraphKit'
    );
    drawGraphKitFigure(readGraphKitSource(source), null);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

// Leaves the previews of charts that can be drawn behind. The others keep
// theirs and are named, so the author hears about it.
export const dropChartPreviews = async <TFigure extends ChartPreviewFields>(
  figures: TFigure[],
): Promise<{ figures: TFigure[]; keptPictures: KeptChartPicture[] }> => {
  const keptPictures: KeptChartPicture[] = [];
  const checked: TFigure[] = [];
  for (const [index, figure] of figures.entries()) {
    // A ZIP may leave out how a picture came to be.
    const imageSource = portableImageSource(figure);
    if (!isChartWithPreview({ ...figure, imageSource })) {
      checked.push(figure);
      continue;
    }
    const reason = await findChartDrawingError(String(figure.diagramSource));
    if (reason === null) {
      checked.push({ ...figure, imageUrl: '' });
      continue;
    }
    checked.push(figure);
    keptPictures.push({
      figureName: isNonEmptyString(figure.name)
        ? figure.name
        : `Figure ${index + 1}`,
      reason,
    });
  }
  return { figures: checked, keptPictures };
};

export const describeKeptChartPicture = ({
  figureName,
  reason,
}: KeptChartPicture): string =>
  `“${figureName}” is a chart this version of Researcher cannot draw (${reason}). It is imported as the picture that came with it, and its data is kept.`;
