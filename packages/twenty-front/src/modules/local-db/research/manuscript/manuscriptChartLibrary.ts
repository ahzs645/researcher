import { isNonEmptyString } from '@sniptt/guards';

import { isGraphKitSource } from './manuscriptDiagram';
import { resolveFigureImage } from './manuscriptImages';
import { type NumberedFigure } from './manuscriptTypes';

export type ManuscriptChart = {
  id: string;
  name: string;
  source: string;
};

const NAME_LENGTH = 60;

// The paper's charts whose data is at hand, so that they can be drawn again
// inside another figure. A picture that was uploaded over one is not a chart.
export const manuscriptChartLibrary = (
  figures: NumberedFigure[],
): ManuscriptChart[] =>
  figures.flatMap((figure) => {
    const source = figure.diagramSource;
    if (
      !isNonEmptyString(source) ||
      !isGraphKitSource(source) ||
      resolveFigureImage(figure).kind !== 'none'
    ) {
      return [];
    }
    const title = (figure.caption ?? figure.name ?? '').trim();
    const short =
      title.length > NAME_LENGTH ? `${title.slice(0, NAME_LENGTH)}…` : title;
    return [
      {
        id: figure.id,
        name: short.length > 0 ? `${figure.label} · ${short}` : figure.label,
        source,
      },
    ];
  });
