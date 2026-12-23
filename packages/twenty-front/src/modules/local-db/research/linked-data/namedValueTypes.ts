import { type RowFilter } from './dataFilters';
import { type DataStatistic } from './dataStatistics';
import { type ValueFormat } from './valueFormat';

// The numbers of a paper, each with a name its text can use as `{{name}}`.
// Kept as JSON in the paper's `namedValues`.

export const FIT_QUANTITIES = [
  'SLOPE',
  'SLOPE_INTERVAL',
  'SLOPE_LOW',
  'SLOPE_HIGH',
  'INTERCEPT',
  'INTERCEPT_INTERVAL',
  'INTERCEPT_LOW',
  'INTERCEPT_HIGH',
  'R2',
  'N',
  'RMSE',
] as const;

export type FitQuantity = (typeof FIT_QUANTITIES)[number];

export const FIT_QUANTITY_LABELS: Record<FitQuantity, string> = {
  SLOPE: 'Slope',
  SLOPE_INTERVAL: 'Slope, 95% interval',
  SLOPE_LOW: 'Slope, lower end of the 95% interval',
  SLOPE_HIGH: 'Slope, upper end of the 95% interval',
  INTERCEPT: 'Intercept',
  INTERCEPT_INTERVAL: 'Intercept, 95% interval',
  INTERCEPT_LOW: 'Intercept, lower end of the 95% interval',
  INTERCEPT_HIGH: 'Intercept, upper end of the 95% interval',
  R2: 'R²',
  N: 'Number of points',
  RMSE: 'RMSE',
};

// Which series of a figure. A figure with one panel has panel 0.
export type SeriesAddress = {
  panel: number;
  series: number;
  seriesName: string;
};

export type NamedValueSource =
  | {
      kind: 'DATASET';
      datasetId: string;
      statistic: DataStatistic;
      column?: string;
      percentile?: number;
      filters?: RowFilter[];
    }
  // The figure is named by its reference key, which stays the same when a
  // paper is copied or imported and its figures get new ids.
  | ({ kind: 'FIT'; figureKey: string; quantity: FitQuantity } & SeriesAddress)
  | { kind: 'FORMULA'; expression: string }
  | { kind: 'TYPED'; text: string };

export type ValueResult = number | string | [number, number];

export type NamedValue = {
  name: string;
  source: NamedValueSource;
  format: ValueFormat;
  // Where a typed number comes from, or anything else worth knowing.
  note?: string;
  // What was worked out last, which is what the paper prints. A formula and a
  // typed value are read afresh each time and store nothing.
  result?: ValueResult;
  // The fitted points behind `result`. See seriesInputFingerprint.
  input?: string;
  calculatedAt?: string;
};

export const VALUE_NAME_RE = /^[A-Za-z]\w*$/;
