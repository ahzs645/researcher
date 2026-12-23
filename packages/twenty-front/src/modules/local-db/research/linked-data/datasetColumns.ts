import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

import {
  type ErrorColumns,
  linkColumnNames,
  parseDataLinks,
  type SeriesLink,
} from './chartLinkTypes';
import { figureKeyOf } from './chartSeries';
import { type RowFilter } from './dataFilters';
import { type NamedValue } from './namedValueTypes';

// Which columns of a dataset a paper reads, and how they follow a renamed one.

export type ColumnUse = { column: string; usedBy: string[] };

// From the old name of a column to the new one.
export type ColumnMapping = Readonly<Record<string, string>>;

export const valueColumnNames = ({ source }: NamedValue): string[] =>
  source.kind === 'DATASET'
    ? [
        ...(source.column === undefined ? [] : [source.column]),
        ...(source.filters ?? []).map(({ column }) => column),
      ]
    : [];

export const listColumnUses = (
  datasetId: string,
  figures: FigureLike[],
  values: NamedValue[],
): ColumnUse[] => {
  const usedBy = new Map<string, Set<string>>();
  const add = (columns: string[], user: string) => {
    for (const column of columns) {
      usedBy.set(column, (usedBy.get(column) ?? new Set()).add(user));
    }
  };
  for (const figure of figures) {
    for (const link of parseDataLinks(figure.dataLinks)) {
      if (link.datasetId !== datasetId) continue;
      add(linkColumnNames(link), `chart #${figureKeyOf(figure)}`);
    }
  }
  for (const value of values) {
    if (
      value.source.kind === 'DATASET' &&
      value.source.datasetId === datasetId
    ) {
      add(valueColumnNames(value), `number ${value.name}`);
    }
  }
  return [...usedBy].map(([column, users]) => ({
    column,
    usedBy: [...users],
  }));
};

// The charts and numbers of a paper that follow a dataset, one that only counts
// its rows included.
export const listDatasetUsers = (
  datasetId: string,
  figures: FigureLike[],
  values: NamedValue[],
): string[] => [
  ...figures
    .filter(({ dataLinks }) =>
      parseDataLinks(dataLinks).some((link) => link.datasetId === datasetId),
    )
    .map((figure) => `chart #${figureKeyOf(figure)}`),
  ...values
    .filter(
      ({ source }) =>
        source.kind === 'DATASET' && source.datasetId === datasetId,
    )
    .map(({ name }) => `number ${name}`),
];

export const renameLinkColumns = (
  link: SeriesLink,
  mapping: ColumnMapping,
): SeriesLink => {
  const rename = (column: string) => mapping[column] ?? column;
  const renameError = (error: ErrorColumns): ErrorColumns =>
    error.kind === 'EVEN'
      ? { ...error, column: rename(error.column) }
      : error.kind === 'UNEVEN'
        ? { ...error, below: rename(error.below), above: rename(error.above) }
        : { ...error, low: rename(error.low), high: rename(error.high) };
  return {
    ...link,
    x: rename(link.x),
    y: rename(link.y),
    ...(link.xError === undefined ? {} : { xError: renameError(link.xError) }),
    ...(link.yError === undefined ? {} : { yError: renameError(link.yError) }),
    ...(link.color === undefined ? {} : { color: rename(link.color) }),
    filters: renameFilterColumns(link.filters, mapping),
  };
};

const renameFilterColumns = (
  filters: RowFilter[],
  mapping: ColumnMapping,
): RowFilter[] =>
  filters.map((filter) => ({
    ...filter,
    column: mapping[filter.column] ?? filter.column,
  }));

export const renameValueColumns = (
  value: NamedValue,
  mapping: ColumnMapping,
): NamedValue => {
  const { source } = value;
  if (source.kind !== 'DATASET') return value;
  return {
    ...value,
    source: {
      ...source,
      ...(source.column === undefined
        ? {}
        : { column: mapping[source.column] ?? source.column }),
      ...(source.filters === undefined
        ? {}
        : { filters: renameFilterColumns(source.filters, mapping) }),
    },
  };
};
