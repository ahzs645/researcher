import { type ErrorBar } from './chartSeries';
import {
  type ErrorColumns,
  errorColumnNames,
  type SeriesColumns,
} from './chartLinkTypes';
import { selectRows } from './dataFilters';
import { dataFingerprint } from './dataFingerprint';
import {
  cellNumber,
  columnIndex,
  type DataTable,
  isMissingCell,
} from './dataTable';

// A chart's series worked out from a dataset's columns.

export type AxisKind = 'NUMBER' | 'TIME' | 'CATEGORY';

export type SeriesReadings = {
  points: [number, number][];
  // The name of each point's category. `points` holds their places only once
  // every series of the panel is known.
  categories?: string[];
  xErrors?: ErrorBar[];
  yErrors?: ErrorBar[];
  colorValues?: (number | null)[];
  // Rows left out because X or Y is empty.
  emptyRowCount: number;
};

export type SeriesReadingsResult =
  | { readings: SeriesReadings }
  | { problem: string };

const usedColumns = (columns: SeriesColumns): string[] => [
  columns.x,
  columns.y,
  ...errorColumnNames(columns.xError),
  ...errorColumnNames(columns.yError),
  ...(columns.color === undefined ? [] : [columns.color]),
];

const missingColumn = (
  table: DataTable,
  columns: SeriesColumns,
): string | undefined =>
  usedColumns(columns).find((column) => columnIndex(table, column) < 0);

// The cells a series comes from, summed up. Undefined when a column is gone.
export const seriesInputOf = (
  table: DataTable,
  columns: SeriesColumns,
): string | undefined => {
  if (missingColumn(table, columns) !== undefined) return undefined;
  const selection = selectRows(table, columns.filters);
  if ('problem' in selection) return undefined;
  const indexes = usedColumns(columns).map((column) =>
    columnIndex(table, column),
  );
  return dataFingerprint(
    JSON.stringify(
      selection.rows.map((row) =>
        indexes.map((index) => table.rows[row][index]),
      ),
    ),
  );
};

class CellProblem extends Error {}

const readNumber = (
  table: DataTable,
  row: number,
  column: string,
): number | undefined => {
  const cell = table.rows[row][columnIndex(table, column)];
  if (isMissingCell(cell)) return undefined;
  const value = cellNumber(cell);
  if (value === undefined) {
    throw new CellProblem(
      `“${column}” holds “${cell}” in row ${row + 1}, which is not a number. Filter by “${column} is a number” to leave such rows out.`,
    );
  }
  return value;
};

const readError = (
  table: DataTable,
  row: number,
  error: ErrorColumns,
  value: number,
): ErrorBar => {
  const [first, second] = errorColumnNames(error).map((column) =>
    readNumber(table, row, column),
  );
  if (first === undefined) return null;
  if (error.kind === 'EVEN') return first;
  if (second === undefined) return null;
  const bar: [number, number] =
    error.kind === 'UNEVEN' ? [first, second] : [value - first, second - value];
  if (bar[0] < 0 || bar[1] < 0) {
    throw new CellProblem(
      error.kind === 'ENDS'
        ? `Row ${row + 1} has a value outside its interval from “${error.low}” to “${error.high}”.`
        : `Row ${row + 1} has an error below zero.`,
    );
  }
  return bar;
};

export const readSeriesColumns = (
  table: DataTable,
  columns: SeriesColumns,
  axis: AxisKind,
  // GraphKit's own reading of a written date.
  parseTime: (text: string) => number | undefined,
): SeriesReadingsResult => {
  const missing = missingColumn(table, columns);
  if (missing !== undefined) {
    return { problem: `There is no column “${missing}”.` };
  }
  const selection = selectRows(table, columns.filters);
  if ('problem' in selection) return selection;

  const readings: SeriesReadings = { points: [], emptyRowCount: 0 };
  const categories: string[] = [];
  const xIndex = columnIndex(table, columns.x);
  try {
    for (const row of selection.rows) {
      const xCell = table.rows[row][xIndex];
      const y = readNumber(table, row, columns.y);
      if (isMissingCell(xCell) || y === undefined) {
        readings.emptyRowCount += 1;
        continue;
      }
      let x = 0;
      if (axis === 'NUMBER') {
        x = readNumber(table, row, columns.x) as number;
      } else if (axis === 'TIME') {
        const time = parseTime(xCell);
        if (time === undefined) {
          throw new CellProblem(
            `“${columns.x}” holds “${xCell}” in row ${row + 1}, which is not a date such as 2024-03-05 or 2024-03-05 14:30.`,
          );
        }
        x = time;
      } else {
        if (categories.includes(xCell)) {
          throw new CellProblem(
            `“${columns.x}” names “${xCell}” twice, and a bar shows one value. Filter the rows, or summarise them first.`,
          );
        }
        categories.push(xCell);
      }
      readings.points.push([x, y]);
      if (columns.xError !== undefined && axis === 'NUMBER') {
        (readings.xErrors ??= []).push(
          readError(table, row, columns.xError, x),
        );
      }
      if (columns.yError !== undefined) {
        (readings.yErrors ??= []).push(
          readError(table, row, columns.yError, y),
        );
      }
      if (columns.color !== undefined) {
        (readings.colorValues ??= []).push(
          readNumber(table, row, columns.color) ?? null,
        );
      }
    }
  } catch (error) {
    if (error instanceof CellProblem) return { problem: error.message };
    throw error;
  }
  if (readings.points.length === 0) {
    return { problem: 'No row is left to draw.' };
  }
  return {
    readings: axis === 'CATEGORY' ? { ...readings, categories } : readings,
  };
};
