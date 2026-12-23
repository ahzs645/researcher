import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

import {
  findFigureByKey,
  findSeries,
  readChartPanels,
  seriesInputFingerprint,
} from './chartSeries';
import { describeFilters } from './dataFilters';
import { dataFingerprint } from './dataFingerprint';
import {
  computeStatistic,
  DATA_STATISTIC_LABELS,
  type StatisticResult,
} from './dataStatistics';
import { cellNumber, datasetTableText, readDatasetTable } from './dataTable';
import {
  FIT_QUANTITY_LABELS,
  type NamedValue,
  type NamedValueSource,
  type ValueResult,
} from './namedValueTypes';
import {
  ArithmeticError,
  calculateArithmetic,
  namesInArithmetic,
  parseArithmetic,
} from './valueArithmetic';
import { formatInterval, formatNumber, REAL_MINUS } from './valueFormat';

export type LinkedDataset = {
  id: string;
  name?: string | null;
  dataTable?: string | null;
  dataGrid?: string | null;
  sourceFileName?: string | null;
  sourceNote?: string | null;
  dataDate?: string | null;
  contentHash?: string | null;
};

export type ValueState =
  | { status: 'READY'; text: string; result: ValueResult }
  // Printed as it was worked out last, although what is behind it has changed
  // or is gone.
  | { status: 'STALE'; text: string; result: ValueResult; reason: string }
  // Nothing to print.
  | { status: 'MISSING'; reason: string };

export type NamedValueContext = {
  values: NamedValue[];
  // Every figure of the paper, those of a group that is off included.
  figures: FigureLike[];
  // Left out while they are still being read: nothing is called out of date
  // for want of looking.
  datasets?: readonly LinkedDataset[];
};

export const formatResult = (
  result: ValueResult,
  format: NamedValue['format'],
): string =>
  typeof result === 'string'
    ? result
    : typeof result === 'number'
      ? formatNumber(result, format)
      : formatInterval(result, format);

const recentStatistics = new Map<string, StatisticResult>();
const RECENT_STATISTIC_COUNT = 400;

export const computeDatasetValue = (
  source: Extract<NamedValueSource, { kind: 'DATASET' }>,
  dataset: LinkedDataset,
): StatisticResult => {
  const text = datasetTableText(dataset);
  const table = readDatasetTable(dataset);
  if (text === undefined || table === undefined) {
    return {
      problem: `The dataset “${dataset.name ?? 'Untitled'}” holds no table.`,
    };
  }
  const { datasetId: _datasetId, kind: _kind, ...request } = source;
  const key = `${dataFingerprint(text)}|${JSON.stringify(request)}`;
  const known = recentStatistics.get(key);
  if (known !== undefined) return known;
  const result = computeStatistic(table, request);
  if (recentStatistics.size >= RECENT_STATISTIC_COUNT) {
    recentStatistics.delete(recentStatistics.keys().next().value as string);
  }
  recentStatistics.set(key, result);
  return result;
};

const isSameResult = (first: ValueResult, second: ValueResult): boolean =>
  JSON.stringify(first) === JSON.stringify(second);

const storedState = (
  value: NamedValue,
  reason: string | undefined,
): ValueState => {
  if (value.result === undefined) {
    return {
      status: 'MISSING',
      reason: reason ?? 'It has not been worked out yet.',
    };
  }
  const text = formatResult(value.result, value.format);
  return reason === undefined
    ? { status: 'READY', text, result: value.result }
    : { status: 'STALE', text, result: value.result, reason };
};

const datasetState = (
  value: NamedValue,
  source: Extract<NamedValueSource, { kind: 'DATASET' }>,
  datasets: readonly LinkedDataset[] | undefined,
): ValueState => {
  if (datasets === undefined) return storedState(value, undefined);
  const dataset = datasets.find(({ id }) => id === source.datasetId);
  if (dataset === undefined) {
    return storedState(value, 'Its dataset is no longer in the workspace.');
  }
  const now = computeDatasetValue(source, dataset);
  if ('problem' in now) return storedState(value, now.problem);
  return storedState(
    value,
    value.result !== undefined && isSameResult(now.value, value.result)
      ? undefined
      : `“${dataset.name ?? 'The dataset'}” now gives ${formatResult(now.value, value.format)}.`,
  );
};

const fitState = (
  value: NamedValue,
  source: Extract<NamedValueSource, { kind: 'FIT' }>,
  figures: FigureLike[],
): ValueState => {
  const figure = findFigureByKey(figures, source.figureKey);
  if (figure === undefined) {
    return storedState(value, `The figure #${source.figureKey} is gone.`);
  }
  const found = findSeries(
    readChartPanels(figure.diagramSource) ?? [],
    source,
    (series) => seriesInputFingerprint(series) === value.input,
  );
  if (found === undefined) {
    return storedState(
      value,
      `The series “${source.seriesName || source.series + 1}” is not in #${source.figureKey} any more.`,
    );
  }
  if (found.series.fit === undefined) {
    return storedState(
      value,
      `“${source.seriesName}” in #${source.figureKey} has no fitted line.`,
    );
  }
  if (value.result === undefined && value.input !== undefined) {
    return {
      status: 'MISSING',
      reason: `The line in #${source.figureKey} gives no such number for the points there are.`,
    };
  }
  return storedState(
    value,
    value.input === seriesInputFingerprint(found.series)
      ? undefined
      : `The points or the fit in #${source.figureKey} have changed since.`,
  );
};

const typedState = (value: NamedValue, text: string): ValueState => {
  const typed = text.trim();
  if (typed === '') return { status: 'MISSING', reason: 'Nothing is typed.' };
  const number = cellNumber(typed);
  if (number === undefined) {
    return { status: 'READY', text: typed, result: typed };
  }
  return {
    status: 'READY',
    // "0.10" typed by hand keeps its last digit.
    text:
      value.format.rounding === 'PLAIN' &&
      value.format.percent !== true &&
      (value.format.thousands ?? 'NONE') === 'NONE'
        ? typed.replace(/^-/, REAL_MINUS)
        : formatNumber(number, value.format),
    result: number,
  };
};

// What every number of the paper prints now, and whether it still follows from
// its data. Nothing is fitted here: a fit needs the chart code, so its last
// result is stored and checked against the points it came from.
export const evaluateNamedValues = ({
  values,
  figures,
  datasets,
}: NamedValueContext): Map<string, ValueState> => {
  const states = new Map<string, ValueState>();
  const byName = new Map(values.map((value) => [value.name, value]));
  const counts = new Map<string, number>();
  for (const { name } of values) counts.set(name, (counts.get(name) ?? 0) + 1);

  const formulaState = (
    value: NamedValue,
    expression: string,
    path: string[],
  ): ValueState => {
    try {
      const tree = parseArithmetic(expression);
      const outdated: string[] = [];
      for (const name of namesInArithmetic(tree)) {
        if (path.includes(name)) {
          throw new ArithmeticError(
            `It is worked out from itself: ${[...path.slice(path.indexOf(name)), name].join(' → ')}.`,
          );
        }
        const state = stateOf(name, path);
        if (state === undefined) {
          throw new ArithmeticError(`There is no number called “${name}”.`);
        }
        if (state.status === 'MISSING') {
          throw new ArithmeticError(
            state.reason.startsWith('It is worked out from itself')
              ? state.reason
              : `“${name}” has no value. ${state.reason}`,
          );
        }
        if (typeof state.result !== 'number') {
          throw new ArithmeticError(
            typeof state.result === 'string'
              ? `“${name}” is text, not a number.`
              : `“${name}” is an interval. Use its lower or upper end.`,
          );
        }
        if (state.status === 'STALE') outdated.push(name);
      }
      const result = calculateArithmetic(tree, (name) => {
        const state = states.get(name);
        if (
          state === undefined ||
          state.status === 'MISSING' ||
          typeof state.result !== 'number'
        ) {
          throw new ArithmeticError(`“${name}” has no value.`);
        }
        return state.result;
      });
      const text = formatNumber(result, value.format);
      return outdated.length === 0
        ? { status: 'READY', text, result }
        : {
            status: 'STALE',
            text,
            result,
            reason: `It uses ${outdated.join(', ')}, which ${outdated.length === 1 ? 'is' : 'are'} out of date.`,
          };
    } catch (error) {
      return {
        status: 'MISSING',
        reason:
          error instanceof ArithmeticError
            ? error.message
            : 'The calculation could not be worked out.',
      };
    }
  };

  const stateOf = (name: string, path: string[]): ValueState | undefined => {
    const known = states.get(name);
    if (known !== undefined) return known;
    const value = byName.get(name);
    if (value === undefined) return undefined;
    const { source } = value;
    const state: ValueState =
      (counts.get(name) ?? 0) > 1
        ? { status: 'MISSING', reason: `Two numbers are called “${name}”.` }
        : source.kind === 'DATASET'
          ? datasetState(value, source, datasets)
          : source.kind === 'FIT'
            ? fitState(value, source, figures)
            : source.kind === 'TYPED'
              ? typedState(value, source.text)
              : formulaState(value, source.expression, [...path, name]);
    states.set(name, state);
    return state;
  };

  for (const { name } of values) stateOf(name, []);
  return states;
};

// Where a number comes from, in a sentence.
export const describeValueOrigin = (
  { source, note }: NamedValue,
  datasets: readonly LinkedDataset[] = [],
): string => {
  const about = note === undefined ? '' : ` ${note}`;
  switch (source.kind) {
    case 'DATASET': {
      const dataset = datasets.find(({ id }) => id === source.datasetId);
      const statistic =
        source.statistic === 'PERCENTILE'
          ? `Percentile ${source.percentile ?? ''}`
          : DATA_STATISTIC_LABELS[source.statistic];
      const filters = describeFilters(source.filters);
      return `${statistic} of ${source.column ?? 'rows'} in ${dataset?.name ?? 'a dataset that is gone'}${filters === '' ? '' : `, where ${filters}`}.${about}`;
    }
    case 'FIT':
      return `${FIT_QUANTITY_LABELS[source.quantity]} of the line through “${source.seriesName || `Series ${source.series + 1}`}” in #${source.figureKey}.${about}`;
    case 'FORMULA':
      return `Worked out as ${source.expression}.${about}`;
    case 'TYPED':
      return `Typed by hand.${about}`;
  }
};
