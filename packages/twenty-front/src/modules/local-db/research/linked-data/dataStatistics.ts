import {
  cellNumber,
  columnIndex,
  type DataTable,
  isMissingCell,
} from './dataTable';
import { type RowFilter, selectRows } from './dataFilters';

export const DATA_STATISTICS = [
  'COUNT',
  'MEAN',
  'MEDIAN',
  'PERCENTILE',
  'SD',
  'MIN',
  'MAX',
  'SUM',
  'CELL',
] as const;

export type DataStatistic = (typeof DATA_STATISTICS)[number];

export const DATA_STATISTIC_LABELS: Record<DataStatistic, string> = {
  COUNT: 'Count',
  MEAN: 'Mean',
  MEDIAN: 'Median',
  PERCENTILE: 'Percentile',
  SD: 'Standard deviation',
  MIN: 'Smallest',
  MAX: 'Largest',
  SUM: 'Sum',
  CELL: 'One cell',
};

export type StatisticRequest = {
  statistic: DataStatistic;
  // A count without a column counts rows.
  column?: string;
  // 0 to 100.
  percentile?: number;
  filters?: RowFilter[];
};

export type StatisticResult = { value: number | string } | { problem: string };

const sumOf = (values: number[]): number => {
  // Neumaier's sum: a long column of small readings keeps its last digits.
  let total = 0;
  let correction = 0;
  for (const value of values) {
    const next = total + value;
    correction +=
      Math.abs(total) >= Math.abs(value)
        ? total - next + value
        : value - next + total;
    total = next;
  }
  return total + correction;
};

const meanOf = (values: number[]): number => sumOf(values) / values.length;

// Straight line between the two nearest readings, as R, NumPy and Excel's
// PERCENTILE.INC do unless told otherwise.
export const percentileOf = (values: number[], percentile: number): number => {
  const sorted = [...values].sort((first, second) => first - second);
  const place = ((sorted.length - 1) * percentile) / 100;
  const below = Math.floor(place);
  const above = Math.min(below + 1, sorted.length - 1);
  return sorted[below] + (sorted[above] - sorted[below]) * (place - below);
};

// Of a sample, over n - 1.
export const standardDeviationOf = (values: number[]): number => {
  const mean = meanOf(values);
  return Math.sqrt(
    sumOf(values.map((value) => (value - mean) ** 2)) / (values.length - 1),
  );
};

const calculate = (
  statistic: Exclude<DataStatistic, 'COUNT' | 'CELL'>,
  values: number[],
  percentile: number,
): number => {
  switch (statistic) {
    case 'MEAN':
      return meanOf(values);
    case 'MEDIAN':
      return percentileOf(values, 50);
    case 'PERCENTILE':
      return percentileOf(values, percentile);
    case 'SD':
      return standardDeviationOf(values);
    case 'MIN':
      return values.reduce((least, value) => Math.min(least, value));
    case 'MAX':
      return values.reduce((most, value) => Math.max(most, value));
    case 'SUM':
      return sumOf(values);
  }
};

// Empty cells are left out. A cell with text where a number belongs is not: it
// may be a reading below detection, and dropping it would change the result
// without a word.
export const computeStatistic = (
  table: DataTable,
  { statistic, column, percentile, filters = [] }: StatisticRequest,
): StatisticResult => {
  const selection = selectRows(table, filters);
  if ('problem' in selection) return selection;
  const { rows } = selection;
  if (statistic === 'COUNT' && column === undefined) {
    return { value: rows.length };
  }
  if (column === undefined) return { problem: 'Choose a column.' };
  const index = columnIndex(table, column);
  if (index < 0) return { problem: `There is no column “${column}”.` };

  if (statistic === 'CELL') {
    if (rows.length !== 1) {
      return {
        problem: `The filters leave ${rows.length} rows, and one cell needs exactly one.`,
      };
    }
    const cell = table.rows[rows[0]][index];
    if (isMissingCell(cell)) return { problem: 'That cell is empty.' };
    return { value: cellNumber(cell) ?? cell.trim() };
  }

  const cells = rows
    .map((row) => ({ row, cell: table.rows[row][index] }))
    .filter(({ cell }) => !isMissingCell(cell));
  if (statistic === 'COUNT') return { value: cells.length };

  const words = cells.filter(({ cell }) => cellNumber(cell) === undefined);
  if (words.length > 0) {
    return {
      problem: `“${column}” holds ${words.length === 1 ? 'a cell that is' : `${words.length} cells that are`} not a number, first “${words[0].cell}” in row ${words[0].row + 1}. Filter by “${column} is a number” to leave ${words.length === 1 ? 'it' : 'them'} out.`,
    };
  }
  const values = cells.map(({ cell }) => cellNumber(cell) as number);
  if (values.length === 0) return { problem: 'No reading is left to use.' };
  if (statistic === 'SD' && values.length < 2) {
    return { problem: 'A standard deviation needs two readings or more.' };
  }
  if (
    statistic === 'PERCENTILE' &&
    (percentile === undefined ||
      !Number.isFinite(percentile) ||
      percentile < 0 ||
      percentile > 100)
  ) {
    return { problem: 'A percentile is a number from 0 to 100.' };
  }
  return { value: calculate(statistic, values, percentile ?? 50) };
};
