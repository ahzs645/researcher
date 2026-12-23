import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

import { seriesInputOf } from './chartLinkSeries';
import {
  linkColumnNames,
  parseDataLinks,
  type SeriesLink,
} from './chartLinkTypes';
import {
  type ChartPanel,
  findSeries,
  figureKeyOf,
  readChartPanels,
  seriesDataFingerprint,
} from './chartSeries';
import { readDatasetTable } from './dataTable';
import { type LinkedDataset } from './namedValues';

export type ChartLinkState = {
  link: SeriesLink;
  // Where the series is now. Undefined when it is gone.
  series?: number;
  // The dataset holds other values than the series was drawn from.
  isOutdated: boolean;
  // Someone typed over the values that were drawn.
  isEdited: boolean;
  // The link cannot be followed any more, and why.
  problem?: string;
};

export const findLinkedSeries = (
  panels: (ChartPanel | undefined)[],
  link: SeriesLink,
) =>
  findSeries(
    panels,
    link,
    (series, categories) =>
      seriesDataFingerprint(series, categories) === link.drawn,
  );

const recentInputs = new WeakMap<object, Map<string, string | undefined>>();

const linkInput = (
  table: NonNullable<ReturnType<typeof readDatasetTable>>,
  link: SeriesLink,
): string | undefined => {
  const known =
    recentInputs.get(table) ?? new Map<string, string | undefined>();
  recentInputs.set(table, known);
  const { x, y, xError, yError, color, filters } = link;
  const key = JSON.stringify([x, y, xError, yError, color, filters]);
  if (!known.has(key)) known.set(key, seriesInputOf(table, link));
  return known.get(key);
};

// How every linked series of a figure stands against its dataset. Without the
// datasets, only edits by hand can be told.
export const chartLinkStates = (
  figure: Pick<FigureLike, 'diagramSource' | 'dataLinks'>,
  datasets?: readonly LinkedDataset[],
): ChartLinkState[] => {
  const links = parseDataLinks(figure.dataLinks);
  if (links.length === 0) return [];
  const panels = readChartPanels(figure.diagramSource) ?? [];
  return links.map((link): ChartLinkState => {
    const state = { link, isOutdated: false, isEdited: false };
    const found = findLinkedSeries(panels, link);
    if (found === undefined) {
      return {
        ...state,
        problem: `The series “${link.seriesName || link.series + 1}” is not in the chart any more.`,
      };
    }
    const placed = {
      ...state,
      series: found.address.series,
      isEdited:
        seriesDataFingerprint(
          found.series,
          panels[link.panel]?.options.categories,
        ) !== link.drawn,
    };
    if (datasets === undefined) return placed;
    const dataset = datasets.find(({ id }) => id === link.datasetId);
    if (dataset === undefined) {
      return {
        ...placed,
        problem: 'Its dataset is no longer in the workspace.',
      };
    }
    const name = dataset.name ?? 'Untitled';
    const table = readDatasetTable(dataset);
    if (table === undefined) {
      return { ...placed, problem: `“${name}” holds no table.` };
    }
    const missing = linkColumnNames(link).filter(
      (column) => !table.columns.includes(column),
    );
    if (missing.length > 0) {
      return {
        ...placed,
        problem: `“${name}” has no column “${missing.join('” or “')}” any more.`,
      };
    }
    return { ...placed, isOutdated: linkInput(table, link) !== link.input };
  });
};

export type ChartLinkProblem = {
  severity: 'ERROR' | 'WARNING';
  message: string;
};

export const describeChartLinkProblems = (
  figure: FigureLike,
  datasets?: readonly LinkedDataset[],
): ChartLinkProblem[] =>
  chartLinkStates(figure, datasets).flatMap((state): ChartLinkProblem[] => {
    const { link, isOutdated, isEdited, problem } = state;
    const about = `“${link.seriesName || `Series ${link.series + 1}`}” in the chart #${figureKeyOf(figure)}`;
    return [
      ...(problem !== undefined
        ? [
            {
              severity: 'WARNING' as const,
              message: `${about} can no longer be updated from its data. ${problem} It prints as it was drawn last`,
            },
          ]
        : []),
      ...(isOutdated
        ? [
            {
              severity: 'ERROR' as const,
              message: `${about} is drawn from an earlier version of its dataset`,
            },
          ]
        : []),
      ...(isEdited
        ? [
            {
              severity: 'WARNING' as const,
              message: `${about} was edited by hand, so it no longer shows what its dataset holds`,
            },
          ]
        : []),
    ];
  });
