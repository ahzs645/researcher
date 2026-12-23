import { isNonEmptyString } from '@sniptt/guards';

import { type RowFilter } from './dataFilters';
import { asRecord, readRowFilters } from './namedValueStore';
import { type SeriesAddress } from './namedValueTypes';

// Which columns of which dataset a chart's series are drawn from. Kept as JSON
// in the figure's `dataLinks`, beside the chart: GraphKit drops what it does
// not know from a chart, and the values drawn stay in it, so a chart prints
// the same without its dataset.

export type ErrorColumns =
  // One distance either side of the value.
  | { kind: 'EVEN'; column: string }
  // A distance below and one above.
  | { kind: 'UNEVEN'; below: string; above: string }
  // The ends of an interval around the value.
  | { kind: 'ENDS'; low: string; high: string };

export type SeriesColumns = {
  x: string;
  y: string;
  xError?: ErrorColumns;
  yError?: ErrorColumns;
  // A third variable the points are coloured by.
  color?: string;
  filters: RowFilter[];
};

export type SeriesLink = SeriesAddress &
  SeriesColumns & {
    datasetId: string;
    // The cells the series was made from, and what was drawn from them. The
    // first tells that the data are newer, the second that the chart was
    // edited by hand.
    input: string;
    drawn: string;
  };

const isPlace = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0;

const readErrorColumns = (value: unknown): ErrorColumns | undefined => {
  const error = asRecord(value);
  switch (error?.kind) {
    case 'EVEN':
      return isNonEmptyString(error.column)
        ? { kind: 'EVEN', column: error.column }
        : undefined;
    case 'UNEVEN':
      return isNonEmptyString(error.below) && isNonEmptyString(error.above)
        ? { kind: 'UNEVEN', below: error.below, above: error.above }
        : undefined;
    case 'ENDS':
      return isNonEmptyString(error.low) && isNonEmptyString(error.high)
        ? { kind: 'ENDS', low: error.low, high: error.high }
        : undefined;
    default:
      return undefined;
  }
};

export const parseDataLinks = (
  stored: string | null | undefined,
): SeriesLink[] => {
  if (!isNonEmptyString(stored)) return [];
  let entries: unknown;
  try {
    entries = JSON.parse(stored);
  } catch {
    return [];
  }
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((entry): SeriesLink[] => {
    const link = asRecord(entry);
    if (
      link === undefined ||
      !isPlace(link.panel) ||
      !isPlace(link.series) ||
      !isNonEmptyString(link.datasetId) ||
      !isNonEmptyString(link.x) ||
      !isNonEmptyString(link.y)
    ) {
      return [];
    }
    const xError = readErrorColumns(link.xError);
    const yError = readErrorColumns(link.yError);
    return [
      {
        panel: link.panel,
        series: link.series,
        seriesName: typeof link.seriesName === 'string' ? link.seriesName : '',
        datasetId: link.datasetId,
        x: link.x,
        y: link.y,
        ...(xError === undefined ? {} : { xError }),
        ...(yError === undefined ? {} : { yError }),
        ...(isNonEmptyString(link.color) ? { color: link.color } : {}),
        filters: readRowFilters(link.filters),
        input: typeof link.input === 'string' ? link.input : '',
        drawn: typeof link.drawn === 'string' ? link.drawn : '',
      },
    ];
  });
};

export const serializeDataLinks = (links: SeriesLink[]): string =>
  links.length === 0 ? '' : JSON.stringify(links);

export const errorColumnNames = (error: ErrorColumns | undefined): string[] =>
  error === undefined
    ? []
    : error.kind === 'EVEN'
      ? [error.column]
      : error.kind === 'UNEVEN'
        ? [error.below, error.above]
        : [error.low, error.high];

// Every column a link reads, its filters' included.
export const linkColumnNames = (link: SeriesColumns): string[] => [
  ...new Set([
    link.x,
    link.y,
    ...errorColumnNames(link.xError),
    ...errorColumnNames(link.yError),
    ...(link.color === undefined ? [] : [link.color]),
    ...link.filters.map(({ column }) => column),
  ]),
];
