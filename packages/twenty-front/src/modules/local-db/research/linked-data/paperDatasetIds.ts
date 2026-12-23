import { isNonEmptyString } from '@sniptt/guards';

import { parseDataLinks } from './chartLinkTypes';
import { parseNamedValues } from './namedValueStore';

// The datasets a paper uses: plotted by a figure, linked to a chart's series,
// or behind one of its numbers. They belong to the workspace, not the paper.
export const paperDatasetIds = (
  manuscript: Readonly<Record<string, unknown>> | undefined,
  figures: ReadonlyArray<Readonly<Record<string, unknown>>>,
): string[] => {
  const textOf = (value: unknown) =>
    typeof value === 'string' ? value : undefined;
  return [
    ...new Set(
      [
        ...figures.flatMap(({ datasetId, dataLinks }) => [
          textOf(datasetId),
          ...parseDataLinks(textOf(dataLinks)).map((link) => link.datasetId),
        ]),
        ...parseNamedValues(textOf(manuscript?.namedValues)).map(
          ({ source }) =>
            source.kind === 'DATASET' ? source.datasetId : undefined,
        ),
      ].filter(isNonEmptyString),
    ),
  ];
};
