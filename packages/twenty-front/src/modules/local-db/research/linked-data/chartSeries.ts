import { isNonEmptyString } from '@sniptt/guards';

import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

import { dataFingerprint } from './dataFingerprint';
import { asRecord } from './namedValueStore';
import { type SeriesAddress } from './namedValueTypes';

// The series of a stored chart, read without loading the chart code. GraphKit
// still checks every figure before one is written.

export type ErrorBar = number | [number, number] | null;

export type ChartSeries = {
  name?: string;
  points: [number, number][];
  xErrors?: ErrorBar[];
  yErrors?: ErrorBar[];
  colorValues?: (number | null)[];
  colors?: string[];
  labels?: { point: number }[];
  fit?: { method?: string; lambda?: number; space?: string };
  [key: string]: unknown;
};

export type ChartPanel = {
  title?: string;
  series: ChartSeries[];
  // One of stacked panels, which draws no X errors and no third variable.
  isStacked?: true;
  options: {
    view?: string;
    categories?: string[];
    xScale?: string;
    [key: string]: unknown;
  };
};

type JsonRecord = Record<string, unknown>;

const parsedSources = new Map<string, JsonRecord | undefined>();
const PARSED_SOURCE_COUNT = 40;

// The figure itself, also out of the named chart file GraphKit's editor saves.
const parseFigureSource = (source: string): JsonRecord | undefined => {
  if (parsedSources.has(source)) return parsedSources.get(source);
  let figure: JsonRecord | undefined;
  try {
    const stored = asRecord(JSON.parse(source));
    figure =
      stored?.renderer === 'graph-kit' ? asRecord(stored.source) : stored;
  } catch {
    figure = undefined;
  }
  if (parsedSources.size >= PARSED_SOURCE_COUNT) {
    parsedSources.delete(parsedSources.keys().next().value as string);
  }
  parsedSources.set(source, figure);
  return figure;
};

const isXYChart = (figure: JsonRecord): boolean =>
  figure.kind === 'xy' && Array.isArray(figure.series);

// Charts of one X axis with panels on top of each other. For a link they are
// one chart: its series are those of all its panels, one after the other.
const isStackedChart = (figure: JsonRecord): boolean =>
  figure.kind === 'panels' && Array.isArray(figure.panels);

type StackedPoint = { x: number; y: number | null; range?: unknown };

const stackedPanels = (figure: JsonRecord): JsonRecord[] =>
  (figure.panels as unknown[]).map((panel) => asRecord(panel) ?? {});

const stackedSeriesOf = (panel: JsonRecord): JsonRecord[] =>
  Array.isArray(panel.series)
    ? panel.series.map((series) => asRecord(series) ?? {})
    : [];

const stackedPointsOf = ({ points }: JsonRecord): StackedPoint[] =>
  Array.isArray(points) ? (points as StackedPoint[]) : [];

const isExtent = (range: unknown): range is [number, number] =>
  Array.isArray(range) && range.length === 2;

// Without the noise of taking a range apart and putting it together again.
const clean = (value: number): number => Number(value.toPrecision(12));

// A stacked chart names the ends of a range where the others name errors.
const seriesFromStacked = (stored: JsonRecord): ChartSeries => {
  const { points: _points, ...style } = stored;
  const points = stackedPointsOf(stored).filter(
    (point): point is StackedPoint & { y: number } =>
      typeof point.y === 'number',
  );
  return {
    ...style,
    points: points.map(({ x, y }) => [x, y]),
    ...(points.some(({ range }) => isExtent(range))
      ? {
          yErrors: points.map(({ y, range }) =>
            isExtent(range) ? [clean(y - range[0]), clean(range[1] - y)] : null,
          ),
        }
      : {}),
  };
};

const seriesToStacked = (series: ChartSeries): JsonRecord => {
  const {
    points,
    yErrors,
    xErrors: _xErrors,
    colorValues: _colorValues,
    band,
    ...style
  } = series;
  const observations = points
    .map(([x, y], index) => {
      const error = yErrors?.[index] ?? null;
      const [below, above] = Array.isArray(error) ? error : [error, error];
      return below === null || above === null
        ? { x, y }
        : { x, y, range: [clean(y - below), clean(y + above)] };
    })
    // The order of the rows says nothing, and these charts need one along X.
    .sort((first, second) => first.x - second.x);
  return {
    ...style,
    // A range has to be called something, and without one the legend must not
    // speak of it.
    ...(observations.some((point) => 'range' in point)
      ? { band: band ?? 'Error' }
      : {}),
    points: observations,
  };
};

const panelFigures = (figure: JsonRecord): JsonRecord[] =>
  figure.kind === 'grid' && Array.isArray(figure.panels)
    ? figure.panels.map((panel) => asRecord(asRecord(panel)?.figure) ?? {})
    : [figure];

// One entry per panel, undefined for a panel whose data cannot be linked, such
// as a box plot. Undefined when the source is not a chart at all.
export const readChartPanels = (
  source: string | null | undefined,
): (ChartPanel | undefined)[] | undefined => {
  if (!isNonEmptyString(source) || !source.trimStart().startsWith('{')) {
    return undefined;
  }
  const figure = parseFigureSource(source);
  if (figure === undefined || typeof figure.kind !== 'string') return undefined;
  const titles =
    figure.kind === 'grid' && Array.isArray(figure.panels)
      ? figure.panels.map((panel) => asRecord(panel)?.title)
      : [undefined];
  return panelFigures(figure).map((panel, index) => {
    const title = typeof titles[index] === 'string' ? titles[index] : undefined;
    const named = title === undefined ? {} : { title };
    if (isStackedChart(panel)) {
      return {
        ...named,
        series: stackedPanels(panel)
          .flatMap(stackedSeriesOf)
          .map(seriesFromStacked),
        isStacked: true,
        options: {},
      };
    }
    return isXYChart(panel)
      ? {
          ...named,
          series: panel.series as ChartSeries[],
          options: (asRecord(panel.options) ?? {}) as ChartPanel['options'],
        }
      : undefined;
  });
};

// The source with some panels' series and options replaced. Everything the
// figure holds besides them stays as it was.
export const writeChartPanels = (
  source: string,
  panels: ReadonlyMap<number, ChartPanel>,
): string => {
  const figure = structuredClone(parseFigureSource(source) ?? {});
  panelFigures(figure).forEach((panel, index) => {
    const next = panels.get(index);
    if (next === undefined) return;
    if (isStackedChart(panel)) {
      let start = 0;
      panel.panels = stackedPanels(panel).map((part) => {
        const current = stackedSeriesOf(part);
        const nextSeries = next.series.slice(start, start + current.length);
        start += current.length;
        return {
          ...part,
          series: current.map((stored, place) => {
            const series = nextSeries[place];
            // One that is not linked keeps its notes and gaps.
            return series === undefined ||
              JSON.stringify(series) ===
                JSON.stringify(seriesFromStacked(stored))
              ? stored
              : seriesToStacked(series);
          }),
        };
      });
      return;
    }
    panel.series = next.series;
    panel.options = next.options;
  });
  return JSON.stringify(figure);
};

export const seriesLabel = (series: ChartSeries, index: number): string =>
  isNonEmptyString(series.name?.trim())
    ? // GraphKit's own markup for italics and scripts.
      (series.name as string).replace(/[*_^]\{([^}]*)\}/g, '$1')
    : `Series ${index + 1}`;

const readings = ({ points, xErrors, yErrors }: ChartSeries) => ({
  points,
  xErrors: xErrors ?? null,
  yErrors: yErrors ?? null,
});

// The measurements a series is drawn from. Its style is not part of them.
export const seriesDataFingerprint = (
  series: ChartSeries,
  categories?: string[],
): string =>
  dataFingerprint(
    JSON.stringify({
      ...readings(series),
      colorValues: series.colorValues ?? null,
      categories:
        categories === undefined
          ? null
          : series.points.map(([place]) => categories[place] ?? null),
    }),
  );

// Everything a fit depends on.
export const seriesInputFingerprint = (series: ChartSeries): string =>
  dataFingerprint(
    JSON.stringify({
      ...readings(series),
      method: series.fit?.method ?? null,
      lambda: series.fit?.lambda ?? null,
      space: series.fit?.space ?? null,
    }),
  );

// Finds a series that may have moved since: in its place under its name, then
// by a name no other series has, then by its data. Undefined rather than the
// next best one.
export const findSeries = (
  panels: (ChartPanel | undefined)[],
  { panel, series, seriesName }: SeriesAddress,
  isSameData?: (series: ChartSeries, categories?: string[]) => boolean,
): { series: ChartSeries; address: SeriesAddress } | undefined => {
  const found = panels[panel];
  if (found === undefined) return undefined;
  const at = (index: number) => ({
    series: found.series[index],
    address: {
      panel,
      series: index,
      seriesName: found.series[index].name ?? '',
    },
  });
  const inPlace = found.series[series];
  if (inPlace !== undefined && (inPlace.name ?? '') === seriesName) {
    return at(series);
  }
  const onlyOne = (matches: number[]) =>
    matches.length === 1 ? at(matches[0]) : undefined;
  const places = found.series.map((_, index) => index);
  return (
    onlyOne(
      places.filter((index) => (found.series[index].name ?? '') === seriesName),
    ) ??
    (isSameData === undefined
      ? undefined
      : onlyOne(
          places.filter((index) =>
            isSameData(found.series[index], found.options.categories),
          ),
        ))
  );
};

export const figureKeyOf = (
  figure: Pick<FigureLike, 'id' | 'refKey'>,
): string => figure.refKey?.trim() || figure.id;

export const findFigureByKey = <
  TFigure extends Pick<FigureLike, 'id' | 'refKey'>,
>(
  figures: TFigure[],
  key: string,
): TFigure | undefined =>
  figures.find(
    (figure) => figureKeyOf(figure).toLowerCase() === key.trim().toLowerCase(),
  );
