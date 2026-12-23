import {
  cellNumber,
  columnIndex,
  type DataTable,
  isMissingCell,
} from './dataTable';

export const FILTER_OPERATORS = [
  'EQUALS',
  'NOT_EQUALS',
  'LESS',
  'AT_MOST',
  'GREATER',
  'AT_LEAST',
  'CONTAINS',
  'IS_NUMBER',
  'IS_EMPTY',
  'IS_NOT_EMPTY',
] as const;

export type FilterOperator = (typeof FILTER_OPERATORS)[number];

// A row is used when every filter holds.
export type RowFilter = {
  column: string;
  operator: FilterOperator;
  value?: string;
};

export const FILTER_OPERATOR_LABELS: Record<FilterOperator, string> = {
  EQUALS: 'is',
  NOT_EQUALS: 'is not',
  LESS: 'is below',
  AT_MOST: 'is at most',
  GREATER: 'is above',
  AT_LEAST: 'is at least',
  CONTAINS: 'contains',
  IS_NUMBER: 'is a number',
  IS_EMPTY: 'is empty',
  IS_NOT_EMPTY: 'is not empty',
};

export const filterNeedsValue = (operator: FilterOperator): boolean =>
  !['IS_NUMBER', 'IS_EMPTY', 'IS_NOT_EMPTY'].includes(operator);

const ORDERED_OPERATORS: FilterOperator[] = [
  'LESS',
  'AT_MOST',
  'GREATER',
  'AT_LEAST',
];

// Dates written year first sort as text, once they are equally long.
const DATE_RE = /^\d{4}-\d{2}(?:-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?)?$/;
const comparableDate = (text: string): string | undefined =>
  DATE_RE.test(text) ? text.replace('T', ' ') : undefined;

const compare = (cell: string, value: string): number | undefined => {
  const [first, second] = [cellNumber(cell), cellNumber(value)];
  if (first !== undefined && second !== undefined) return first - second;
  const [firstDate, secondDate] = [comparableDate(cell), comparableDate(value)];
  if (firstDate === undefined || secondDate === undefined) return undefined;
  // "2024-03" is compared with a day as the whole month.
  const length = Math.min(firstDate.length, secondDate.length);
  const [one, other] = [
    firstDate.slice(0, length),
    secondDate.slice(0, length),
  ];
  return one === other ? 0 : one < other ? -1 : 1;
};

const isMatch = (
  cell: string,
  { operator, value = '' }: RowFilter,
): boolean => {
  if (operator === 'IS_EMPTY') return isMissingCell(cell);
  if (operator === 'IS_NOT_EMPTY') return !isMissingCell(cell);
  if (operator === 'IS_NUMBER') return cellNumber(cell) !== undefined;
  const wanted = value.trim();
  if (operator === 'CONTAINS') {
    return cell.toLowerCase().includes(wanted.toLowerCase());
  }
  const [first, second] = [cellNumber(cell), cellNumber(wanted)];
  const isSame =
    first !== undefined && second !== undefined
      ? first === second
      : cell.trim() === wanted;
  if (operator === 'EQUALS') return isSame;
  if (operator === 'NOT_EQUALS') return !isSame;
  const order = compare(cell, wanted);
  if (order === undefined) return false;
  if (operator === 'LESS') return order < 0;
  if (operator === 'AT_MOST') return order <= 0;
  if (operator === 'GREATER') return order > 0;
  return order >= 0;
};

export type RowSelection =
  // Row numbers in the table, from 0.
  { rows: number[] } | { problem: string };

export const selectRows = (
  table: DataTable,
  filters: readonly RowFilter[] = [],
): RowSelection => {
  for (const { column, operator, value } of filters) {
    if (columnIndex(table, column) < 0) {
      return { problem: `There is no column “${column}” to filter by.` };
    }
    if (filterNeedsValue(operator) && (value ?? '').trim() === '') {
      return {
        problem: `The filter on “${column}” has nothing to compare with.`,
      };
    }
    if (
      ORDERED_OPERATORS.includes(operator) &&
      cellNumber(value ?? '') === undefined &&
      comparableDate((value ?? '').trim()) === undefined
    ) {
      return {
        problem: `The filter on “${column}” compares with “${value}”, which is neither a number nor a date such as 2024-03-05.`,
      };
    }
  }
  const indexed = filters.map((filter) => ({
    filter,
    index: columnIndex(table, filter.column),
  }));
  return {
    rows: table.rows.flatMap((row, number) =>
      indexed.every(({ filter, index }) => isMatch(row[index], filter))
        ? [number]
        : [],
    ),
  };
};

export const describeFilters = (filters: readonly RowFilter[] = []): string =>
  filters
    .map(({ column, operator, value }) =>
      [
        column,
        FILTER_OPERATOR_LABELS[operator],
        filterNeedsValue(operator) ? value : '',
      ]
        .join(' ')
        .trim(),
    )
    .join(' and ');
