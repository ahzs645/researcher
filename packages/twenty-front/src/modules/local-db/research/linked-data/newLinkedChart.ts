import { type RowFilter } from './dataFilters';
import { type DataTable, isMissingCell, readDatasetTable } from './dataTable';
import { type ChartTools, drawLinkedChart } from './drawLinkedChart';
import { type SeriesLink, serializeDataLinks } from './chartLinkTypes';
import { type LinkedDataset } from './namedValues';

// A new chart whose series are linked from the start. Everything else about it
// is set in the chart editor, as for any other chart.

export type NewChartChoice = {
  view: 'scatter' | 'line' | 'bar';
  x: string;
  y: string;
  // One distance either side of Y.
  yError: string;
  // A series for each value of this column. Empty draws all rows as one.
  groupBy: string;
  hasFit: boolean;
};

export type NewChart = {
  diagramSource: string;
  dataLinks: string;
  notes: string[];
};

const MOST_SERIES = 12;

const valuesOf = (table: DataTable, column: string): string[] => {
  const index = table.columns.indexOf(column);
  return table.rows
    .map((row) => row[index] ?? '')
    .filter((cell) => !isMissingCell(cell));
};

// Written dates are no numbers, so they need a time axis.
const isTimeColumn = (
  table: DataTable,
  column: string,
  parseTime: ChartTools['parseTime'],
): boolean => {
  const values = valuesOf(table, column);
  return (
    values.length > 0 &&
    values.every(
      (value) =>
        !Number.isFinite(Number(value)) && parseTime(value) !== undefined,
    )
  );
};

export const newLinkedChart = (
  dataset: LinkedDataset,
  { view, x, y, yError, groupBy, hasFit }: NewChartChoice,
  tools: ChartTools,
): { chart: NewChart } | { problem: string } => {
  const table = readDatasetTable(dataset);
  if (table === undefined) return { problem: 'These data hold no table.' };
  if (x === '' || y === '') {
    return { problem: 'Choose the columns for X and Y.' };
  }
  const groups =
    groupBy === '' ? [undefined] : [...new Set(valuesOf(table, groupBy))];
  if (groups.length > MOST_SERIES) {
    return {
      problem: `“${groupBy}” has ${groups.length} different values, and a chart from here gets at most ${MOST_SERIES} series.`,
    };
  }
  const names = groups.map((group) => group ?? y);
  const source = JSON.stringify({
    kind: 'xy',
    version: 1,
    series: names.map((name) => ({
      name,
      points: [],
      ...(hasFit && view === 'scatter' ? { fit: { method: 'ols' } } : {}),
    })),
    options: {
      view,
      legend: names.length > 1 ? 'bottom' : 'none',
      width: 900,
      height: 480,
      grid: true,
      xLabel: x,
      yLabel: y,
      ...(view === 'bar'
        ? { categories: [] }
        : isTimeColumn(table, x, tools.parseTime)
          ? { xScale: 'time' }
          : {}),
    },
  });
  const links = names.map((name, series): SeriesLink => {
    const group = groups[series];
    const filters: RowFilter[] =
      group === undefined
        ? []
        : [{ column: groupBy, operator: 'EQUALS', value: group }];
    return {
      panel: 0,
      series,
      seriesName: name,
      datasetId: dataset.id,
      x,
      y,
      ...(yError === ''
        ? {}
        : { yError: { kind: 'EVEN' as const, column: yError } }),
      filters,
      input: '',
      drawn: '',
    };
  });
  const drawn = drawLinkedChart(source, links, [dataset], tools);
  return 'problem' in drawn
    ? drawn
    : {
        chart: {
          diagramSource: drawn.chart.source,
          dataLinks: serializeDataLinks(drawn.chart.links),
          notes: drawn.chart.notes,
        },
      };
};
