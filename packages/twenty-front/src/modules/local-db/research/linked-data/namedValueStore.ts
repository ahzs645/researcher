import { isNonEmptyString } from '@sniptt/guards';

import { FILTER_OPERATORS, type RowFilter } from './dataFilters';
import { DATA_STATISTICS } from './dataStatistics';
import {
  FIT_QUANTITIES,
  type NamedValue,
  type NamedValueSource,
  VALUE_NAME_RE,
  type ValueResult,
} from './namedValueTypes';
import {
  PLAIN_FORMAT,
  THOUSANDS_SEPARATORS,
  type ValueFormat,
} from './valueFormat';

// Reads and writes the paper's numbers. A paper can come from someone else, so
// an entry that does not hold together is left out rather than trusted.

type UnknownRecord = Record<string, unknown>;

export const asRecord = (value: unknown): UnknownRecord | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as UnknownRecord)
    : undefined;

const isOneOf = <TValue extends string>(
  values: readonly TValue[],
  value: unknown,
): value is TValue => values.includes(value as TValue);

const isPlace = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0;

export const readRowFilters = (value: unknown): RowFilter[] =>
  Array.isArray(value)
    ? value.flatMap((entry): RowFilter[] => {
        const filter = asRecord(entry);
        return typeof filter?.column === 'string' &&
          isOneOf(FILTER_OPERATORS, filter.operator)
          ? [
              {
                column: filter.column,
                operator: filter.operator,
                ...(typeof filter.value === 'string'
                  ? { value: filter.value }
                  : {}),
              },
            ]
          : [];
      })
    : [];

const readSource = (value: unknown): NamedValueSource | undefined => {
  const source = asRecord(value);
  switch (source?.kind) {
    case 'DATASET':
      return isNonEmptyString(source.datasetId) &&
        isOneOf(DATA_STATISTICS, source.statistic)
        ? {
            kind: 'DATASET',
            datasetId: source.datasetId,
            statistic: source.statistic,
            ...(typeof source.column === 'string'
              ? { column: source.column }
              : {}),
            ...(typeof source.percentile === 'number'
              ? { percentile: source.percentile }
              : {}),
            filters: readRowFilters(source.filters),
          }
        : undefined;
    case 'FIT':
      return isNonEmptyString(source.figureKey) &&
        isOneOf(FIT_QUANTITIES, source.quantity) &&
        isPlace(source.panel) &&
        isPlace(source.series)
        ? {
            kind: 'FIT',
            figureKey: source.figureKey,
            quantity: source.quantity,
            panel: source.panel,
            series: source.series,
            seriesName:
              typeof source.seriesName === 'string' ? source.seriesName : '',
          }
        : undefined;
    case 'FORMULA':
      return typeof source.expression === 'string'
        ? { kind: 'FORMULA', expression: source.expression }
        : undefined;
    case 'TYPED':
      return typeof source.text === 'string'
        ? { kind: 'TYPED', text: source.text }
        : undefined;
    default:
      return undefined;
  }
};

const readFormat = (value: unknown): ValueFormat => {
  const format = asRecord(value);
  if (format === undefined) return PLAIN_FORMAT;
  return {
    rounding: isOneOf(['PLAIN', 'DECIMALS', 'SIGNIFICANT'], format.rounding)
      ? format.rounding
      : 'PLAIN',
    ...(isPlace(format.digits) ? { digits: format.digits } : {}),
    ...(isOneOf(THOUSANDS_SEPARATORS, format.thousands)
      ? { thousands: format.thousands }
      : {}),
    ...(format.percent === true ? { percent: true } : {}),
  };
};

const readResult = (value: unknown): ValueResult | undefined => {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Array.isArray(value) &&
    value.length === 2 &&
    value.every(Number.isFinite)
    ? [value[0], value[1]]
    : undefined;
};

export const parseNamedValues = (
  stored: string | null | undefined,
): NamedValue[] => {
  if (!isNonEmptyString(stored)) return [];
  let entries: unknown;
  try {
    entries = JSON.parse(stored);
  } catch {
    return [];
  }
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((entry): NamedValue[] => {
    const value = asRecord(entry);
    const source = readSource(value?.source);
    if (
      value === undefined ||
      source === undefined ||
      typeof value.name !== 'string' ||
      !VALUE_NAME_RE.test(value.name)
    ) {
      return [];
    }
    const result = readResult(value.result);
    return [
      {
        name: value.name,
        source,
        format: readFormat(value.format),
        ...(isNonEmptyString(value.note) ? { note: value.note } : {}),
        ...(result === undefined ? {} : { result }),
        ...(isNonEmptyString(value.input) ? { input: value.input } : {}),
        ...(isNonEmptyString(value.calculatedAt)
          ? { calculatedAt: value.calculatedAt }
          : {}),
      },
    ];
  });
};

// Empty for a paper without numbers, as every paper made before was stored.
export const serializeNamedValues = (values: NamedValue[]): string =>
  values.length === 0 ? '' : JSON.stringify(values);

export const describeResult = (result: ValueResult | undefined): string =>
  result === undefined ? '' : JSON.stringify(result);
