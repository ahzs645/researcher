import {
  FIGURE_STYLE_KEYS,
  type FigureStyle,
} from '@/local-db/research/manuscript/manuscriptFigureStyle';

import { canonicalJson } from './researchHistoryHash';
import { diffSequences, listReplacements } from './researchHistorySequenceDiff';
import {
  describeValue,
  humanizeKey,
  isPlainObject,
  listSettingChanges,
} from './researchHistoryValueDiff';

type ChartSpec = Record<string, unknown>;

type SeriesEntry = { name: string; data: unknown[]; settings: ChartSpec };

const CHART_KIND_LABELS: Record<string, string> = {
  xy: 'XY chart',
  distribution: 'Size distribution',
  panels: 'Stacked panels',
  histogram: 'Histogram',
  box: 'Box plot',
  matrix: 'Heat map',
  radar: 'Radar chart',
};

const SETTING_LABELS: Record<string, string> = {
  widthMm: 'Printed width (mm)',
  heightMm: 'Printed height (mm)',
  aspect: 'Shape',
  mode: 'Shape',
  ratio: 'Shape ratio',
  fontSizePt: 'Text size (pt)',
  fontFamily: 'Font',
  lineWidthPt: 'Line width (pt)',
  markerSizePt: 'Marker size (pt)',
  lastEdge: 'Upper edge of the last bin',
  dash: 'Line style',
  color: 'Colour',
  colors: 'Colours',
  xErrors: 'X error bars',
  yErrors: 'Y error bars',
  fit: 'Fitted line',
  referenceLines: 'Reference lines',
  xLabel: 'X axis title',
  yLabel: 'Y axis title',
  xMin: 'X minimum',
  xMax: 'X maximum',
  yMin: 'Y minimum',
  yMax: 'Y maximum',
  view: 'Chart type',
  showTitle: 'Print the title',
  minorTicks: 'Minor ticks',
  preset: 'Style',
};

// Where each kind of chart keeps its measurements.
const DATA_KEYS = ['points', 'values', 'edges'];

export const chartSettingLabel = (path: string[]): string => {
  const names = path.filter(
    (key) => key !== 'options' && key !== 'publication',
  );
  const last = names.at(-1) ?? path.at(-1) ?? 'Setting';
  return SETTING_LABELS[last] ?? humanizeKey(names.join(' '));
};

// A chart takes the paper's shared style for every setting it does not state
// itself, so it can look different while its own spec stayed the same.
export const describeSharedStyleChanges = (
  chartSource: string,
  before: FigureStyle | null,
  after: FigureStyle | null,
): string[] => {
  const publication = unwrapChart(chartSource)?.publication;
  const own = isPlainObject(publication) ? publication : {};
  const followed = (style: FigureStyle | null) =>
    Object.fromEntries(
      FIGURE_STYLE_KEYS.filter((key) => own[key] === undefined).map((key) => [
        key,
        style?.[key],
      ]),
    );
  return describeSettingChanges(followed(before), followed(after));
};

export const describeSettingChanges = (
  before: unknown,
  after: unknown,
): string[] =>
  listSettingChanges(before, after).map(
    (change) =>
      `${chartSettingLabel(change.path)}: ${describeValue(change.before)} → ${describeValue(change.after)}`,
  );

const count = (amount: number, noun: string): string =>
  `${amount} ${noun}${amount === 1 ? '' : 's'}`;

const unwrapChart = (source: string): ChartSpec | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;
  // GraphKit's editor may save the chart inside a named file.
  const candidates = [parsed, ...Object.values(parsed)].filter(isPlainObject);
  return (
    candidates.find(
      (candidate) =>
        typeof candidate.kind === 'string' &&
        candidate.kind in CHART_KIND_LABELS,
    ) ?? null
  );
};

const toSeries = (value: unknown, prefix: string): SeriesEntry[] =>
  (Array.isArray(value) ? value : [])
    .filter(isPlainObject)
    .map((series, index) => {
      const dataKey = DATA_KEYS.find((key) => Array.isArray(series[key]));
      const settings: ChartSpec = Object.fromEntries(
        Object.entries(series).filter(
          ([key]) => key !== 'name' && !DATA_KEYS.includes(key),
        ),
      );
      // One edge more than there are bins, so it belongs to no value below.
      if (Array.isArray(series.edges)) settings.lastEdge = series.edges.at(-1);
      const name =
        typeof series.name === 'string' && series.name.trim().length > 0
          ? series.name
          : `${index + 1}`;
      return {
        name: `${prefix}${name}`,
        data:
          dataKey === undefined
            ? []
            : dataKey === 'points'
              ? (series.points as unknown[])
              : // Edges and values describe the bins together.
                (series[dataKey] as unknown[]).map((item, position) => [
                  item,
                  Array.isArray(series.edges)
                    ? series.edges[position]
                    : undefined,
                ]),
        settings,
      };
    });

const collectSeries = (chart: ChartSpec): SeriesEntry[] =>
  chart.kind === 'panels' && Array.isArray(chart.panels)
    ? chart.panels
        .filter(isPlainObject)
        .flatMap((panel) =>
          toSeries(panel.series, `${String(panel.label ?? 'Panel')}, `),
        )
    : toSeries(chart.series, '');

// "3 of 120 points changed, 2 added". Null when the data is the same.
export const describeDataChange = (
  before: unknown[],
  after: unknown[],
  noun: string,
): string | null => {
  const replacements = listReplacements(
    diffSequences(before, after, (item) => canonicalJson(item ?? null)),
  );
  let changed = 0;
  let added = 0;
  let removed = 0;
  for (const replacement of replacements) {
    const paired = Math.min(
      replacement.removed.length,
      replacement.added.length,
    );
    changed += paired;
    removed += replacement.removed.length - paired;
    added += replacement.added.length - paired;
  }
  const phrases = [
    changed > 0 ? `${changed} of ${count(before.length, noun)} changed` : null,
    added > 0
      ? changed > 0
        ? `${added} added`
        : `${count(added, noun)} added`
      : null,
    removed > 0
      ? changed + added > 0
        ? `${removed} removed`
        : `${count(removed, noun)} removed`
      : null,
  ].filter((phrase) => phrase !== null);
  return phrases.length === 0 ? null : phrases.join(', ');
};

const describeSeriesChanges = (
  before: SeriesEntry[],
  after: SeriesEntry[],
): string[] => {
  const details: string[] = [];
  const unmatchedBefore = [...before];
  const pairs: Array<[SeriesEntry | undefined, SeriesEntry]> = after.map(
    (series) => {
      const position = unmatchedBefore.findIndex(
        ({ name }) => name === series.name,
      );
      return [
        position === -1 ? undefined : unmatchedBefore.splice(position, 1)[0],
        series,
      ];
    },
  );
  for (const pair of pairs) {
    if (pair[0] !== undefined) continue;
    // A renamed series still has its measurements.
    const position = unmatchedBefore.findIndex(
      ({ data }) =>
        data.length > 0 && canonicalJson(data) === canonicalJson(pair[1].data),
    );
    if (position !== -1) pair[0] = unmatchedBefore.splice(position, 1)[0];
  }
  for (const [previous, series] of pairs) {
    if (previous === undefined) {
      details.push(
        `Series “${series.name}” added (${count(series.data.length, 'point')})`,
      );
      continue;
    }
    if (previous.name !== series.name) {
      details.push(`Series “${previous.name}” renamed to “${series.name}”`);
    }
    const dataChange = describeDataChange(previous.data, series.data, 'point');
    if (dataChange !== null) {
      details.push(`Series “${series.name}”: ${dataChange}`);
    }
    for (const change of describeSettingChanges(
      previous.settings,
      series.settings,
    )) {
      details.push(`Series “${series.name}”, ${change}`);
    }
  }
  for (const series of unmatchedBefore) {
    details.push(
      `Series “${series.name}” removed (${count(series.data.length, 'point')})`,
    );
  }
  return details;
};

const describeRows = (before: unknown, after: unknown, noun: string) => {
  const change = describeDataChange(
    Array.isArray(before) ? before : [],
    Array.isArray(after) ? after : [],
    noun,
  );
  return change === null ? [] : [`Data: ${change}`];
};

const describePanels = (chart: ChartSpec): unknown =>
  Array.isArray(chart.panels)
    ? Object.fromEntries(
        chart.panels
          .filter(isPlainObject)
          .map(({ series: _series, ...panel }, index) => [
            String(panel.label ?? index + 1),
            panel,
          ]),
      )
    : undefined;

// Says in words what differs between two GraphKit specs. Null when either is
// not one, so the caller can fall back to comparing text.
export const describeChartChanges = (
  before: string,
  after: string,
): string[] | null => {
  const first = unwrapChart(before);
  const second = unwrapChart(after);
  if (first === null || second === null) return null;
  const details: string[] = [];
  if (first.kind !== second.kind) {
    details.push(
      `Chart type: ${CHART_KIND_LABELS[String(first.kind)]} → ${CHART_KIND_LABELS[String(second.kind)]}`,
    );
  }
  details.push(
    ...describeSeriesChanges(collectSeries(first), collectSeries(second)),
    ...describeRows(first.bins, second.bins, 'bin'),
    ...describeRows(first.boxes, second.boxes, 'box'),
    ...describeRows(
      Array.isArray(first.cells) ? first.cells.flat() : [],
      Array.isArray(second.cells) ? second.cells.flat() : [],
      'cell',
    ),
  );
  const settingsOf = (chart: ChartSpec) => {
    const {
      kind: _kind,
      version: _version,
      series: _series,
      bins: _bins,
      boxes: _boxes,
      cells: _cells,
      panels: _panels,
      ...settings
    } = chart;
    return { ...settings, panels: describePanels(chart) };
  };
  details.push(
    ...describeSettingChanges(settingsOf(first), settingsOf(second)),
  );
  return details;
};
