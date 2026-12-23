import {
  type AxisKind,
  readSeriesColumns,
  seriesInputOf,
  type SeriesReadings,
} from './chartLinkSeries';
import { type SeriesLink } from './chartLinkTypes';
import {
  type ChartPanel,
  type ChartSeries,
  readChartPanels,
  seriesDataFingerprint,
  seriesLabel,
  writeChartPanels,
} from './chartSeries';
import { readDatasetTable } from './dataTable';
import { type LinkedDataset } from './namedValues';

// Draws the linked series of one chart again from their datasets. The chart
// code is loaded by the caller and handed in, so this stays testable and a
// paper without a chart never loads it.
export type ChartTools = {
  parseTime: (text: string) => number | undefined;
  // Throws GraphKit's own message for a chart it cannot draw, and gives back the
  // source as it would be stored.
  normalize: (source: string) => string;
};

export type DrawnChart = {
  source: string;
  links: SeriesLink[];
  // What the author should know before agreeing.
  notes: string[];
};

export type DrawnChartResult = { chart: DrawnChart } | { problem: string };

const axisOf = ({ options }: ChartPanel): AxisKind =>
  options.categories !== undefined
    ? 'CATEGORY'
    : options.xScale === 'time'
      ? 'TIME'
      : 'NUMBER';

const withReadings = (
  series: ChartSeries,
  readings: SeriesReadings,
  about: string,
  notes: string[],
): ChartSeries => {
  const {
    points: oldPoints,
    xErrors: oldXErrors,
    yErrors: oldYErrors,
    colorValues: oldColorValues,
    colors,
    labels,
    ...style
  } = series;
  const { points, xErrors, yErrors, colorValues, emptyRowCount } = readings;
  if (emptyRowCount > 0) {
    notes.push(
      `${about}: ${emptyRowCount} ${emptyRowCount === 1 ? 'row' : 'rows'} without a reading left out.`,
    );
  }
  const isSame = JSON.stringify(points) === JSON.stringify(oldPoints);
  // Errors and colours that came with other measurements describe those.
  const keepUnlinked = <TValue>(
    old: TValue | undefined,
    next: TValue | undefined,
    name: string,
  ): TValue | undefined => {
    if (next !== undefined || old === undefined) return next;
    if (isSame) return old;
    notes.push(
      `${about}: its ${name} are not linked to a column, so they are taken away.`,
    );
    return undefined;
  };
  const nextXErrors = keepUnlinked(oldXErrors, xErrors, 'X errors');
  const nextYErrors = keepUnlinked(oldYErrors, yErrors, 'Y errors');
  const nextColorValues = keepUnlinked(
    oldColorValues,
    colorValues,
    'colour values',
  );
  const nextLabels = labels?.filter(({ point }) => point < points.length);
  if (!isSame && (labels?.length ?? 0) > 0) {
    notes.push(
      `${about}: labels stay on the same place in the list, so check them.`,
    );
  }
  const next: ChartSeries = {
    ...style,
    points,
    ...(nextXErrors === undefined ? {} : { xErrors: nextXErrors }),
    ...(nextYErrors === undefined ? {} : { yErrors: nextYErrors }),
    ...(nextColorValues === undefined ? {} : { colorValues: nextColorValues }),
    ...(colors === undefined ? {} : { colors: colors.slice(0, points.length) }),
    ...(nextLabels === undefined || nextLabels.length === 0
      ? {}
      : { labels: nextLabels }),
  };
  // A band is shaded between the Y errors.
  if (nextYErrors === undefined) delete next.band;
  return next;
};

type PlacedReadings = { link: SeriesLink; readings: SeriesReadings };

const drawPanel = (
  panel: ChartPanel,
  linked: PlacedReadings[],
  notes: string[],
): ChartPanel | { problem: string } => {
  const byIndex = new Map(
    linked.map((entry) => [entry.link.series, entry.readings]),
  );
  const oldCategories = panel.options.categories;
  if (oldCategories === undefined) {
    return {
      ...panel,
      series: panel.series.map((series, index) => {
        const readings = byIndex.get(index);
        return readings === undefined
          ? series
          : withReadings(
              series,
              readings,
              `“${seriesLabel(series, index)}”`,
              notes,
            );
      }),
    };
  }

  // Bars share one list of names, in the order the data give them.
  const categories = [
    ...new Set(linked.flatMap(({ readings }) => readings.categories ?? [])),
  ];
  const series: ChartSeries[] = [];
  for (const [index, current] of panel.series.entries()) {
    const readings = byIndex.get(index);
    const about = `“${seriesLabel(current, index)}”`;
    if (readings !== undefined) {
      series.push(
        withReadings(
          current,
          {
            ...readings,
            points: readings.points.map(([, y], place) => [
              categories.indexOf(readings.categories?.[place] ?? ''),
              y,
            ]),
          },
          about,
          notes,
        ),
      );
      continue;
    }
    // A series without a link keeps its bars under their names.
    const names = current.points.map(([place]) => oldCategories[place]);
    const gone = names.find((name) => !categories.includes(name));
    if (gone !== undefined) {
      return {
        problem: `${about} has a bar for “${gone}”, which the linked data no longer name. Link it too, or take the bar away.`,
      };
    }
    series.push({
      ...current,
      points: current.points.map(([, y], place) => [
        categories.indexOf(names[place]),
        y,
      ]),
    });
  }
  return { ...panel, series, options: { ...panel.options, categories } };
};

const describeRefusal = (error: unknown): string => {
  const reason =
    error instanceof Error ? error.message.replace(/^GraphKit: /, '') : '';
  return reason.includes('outside axis limits')
    ? 'Some of the values lie outside the axis limits set for this chart. Widen or clear those limits in the chart first.'
    : `The chart cannot be drawn from these data. ${reason}`.trim();
};

export const drawLinkedChart = (
  source: string,
  // With `series` where the series is now. See findLinkedSeries.
  links: SeriesLink[],
  datasets: readonly LinkedDataset[],
  tools: ChartTools,
): DrawnChartResult => {
  const panels = readChartPanels(source);
  if (panels === undefined) return { problem: 'This figure is not a chart.' };
  const notes: string[] = [];
  const inputs = new Map<SeriesLink, string>();
  const drawnPanels = new Map<number, ChartPanel>();

  for (const [panelIndex, panel] of panels.entries()) {
    const panelLinks = links.filter((link) => link.panel === panelIndex);
    if (panelLinks.length === 0) continue;
    if (panel === undefined) {
      return { problem: 'Only line, scatter and bar charts can be linked.' };
    }
    const linked: PlacedReadings[] = [];
    for (const link of panelLinks) {
      const series = panel.series[link.series];
      if (series === undefined) {
        return {
          problem: `The series “${link.seriesName}” is not in the chart any more.`,
        };
      }
      const about = `“${seriesLabel(series, link.series)}”`;
      const dataset = datasets.find(({ id }) => id === link.datasetId);
      const table =
        dataset === undefined ? undefined : readDatasetTable(dataset);
      if (table === undefined) {
        return { problem: `${about} has no dataset to be drawn from.` };
      }
      const result = readSeriesColumns(
        table,
        link,
        axisOf(panel),
        tools.parseTime,
      );
      if ('problem' in result) {
        return { problem: `${about}: ${result.problem}` };
      }
      inputs.set(link, seriesInputOf(table, link) ?? '');
      linked.push({ link, readings: result.readings });
    }
    const drawn = drawPanel(panel, linked, notes);
    if ('problem' in drawn) return drawn;
    drawnPanels.set(panelIndex, drawn);
  }

  let nextSource: string;
  try {
    nextSource = tools.normalize(writeChartPanels(source, drawnPanels));
  } catch (error) {
    return { problem: describeRefusal(error) };
  }
  const nextPanels = readChartPanels(nextSource) ?? [];
  return {
    chart: {
      source: nextSource,
      notes,
      links: links.map((link) => {
        const panel = nextPanels[link.panel];
        const series = panel?.series[link.series];
        return {
          ...link,
          input: inputs.get(link) ?? link.input,
          seriesName: series?.name ?? '',
          drawn:
            series === undefined
              ? link.drawn
              : seriesDataFingerprint(series, panel?.options.categories),
        };
      }),
    },
  };
};
