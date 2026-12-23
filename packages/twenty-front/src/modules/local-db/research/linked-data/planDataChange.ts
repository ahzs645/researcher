import { isChartWithPreview } from '@/local-db/research/manuscript/manuscriptChartPreview';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

import { chartLinkStates } from './chartLinkState';
import {
  parseDataLinks,
  serializeDataLinks,
  type SeriesLink,
} from './chartLinkTypes';
import {
  figureKeyOf,
  findFigureByKey,
  findSeries,
  readChartPanels,
  seriesInputFingerprint,
} from './chartSeries';
import { type LinkedDataTools } from './chartTools';
import {
  type ColumnMapping,
  type ColumnUse,
  listColumnUses,
  renameLinkColumns,
  renameValueColumns,
} from './datasetColumns';
import { datasetTableText, readDatasetTable } from './dataTable';
import { drawLinkedChart } from './drawLinkedChart';
import {
  computeDatasetValue,
  evaluateNamedValues,
  type LinkedDataset,
  type ValueState,
} from './namedValues';
import { parseNamedValues, serializeNamedValues } from './namedValueStore';
import { type NamedValue } from './namedValueTypes';
import { type PlannedRecordChange } from './recordChanges';

// Works out what new data do to a paper, before anything is written. The same
// steps serve three things: replacing a dataset, bringing charts and numbers
// up to date with data that are newer already, and linking a chart.

export type DataChange =
  | {
      kind: 'REPLACE';
      datasetId: string;
      // The new fields of the dataset, its table among them.
      dataset: Record<string, unknown> & { dataTable: string };
      mapping: ColumnMapping;
    }
  | { kind: 'UPDATE' }
  // The links a chart is to have. An empty list only takes them away.
  | { kind: 'LINK'; figureId: string; source: string; links: SeriesLink[] };

export type FigureChange = {
  id: string;
  key: string;
  name: string;
  series: { label: string; pointsBefore: number; pointsAfter: number }[];
  // Series someone edited by hand since they were linked. Those edits go.
  overwritten: string[];
  notes: string[];
  sourceBefore: string;
  sourceAfter: string;
};

export type ValueChange = {
  name: string;
  before: ValueState | undefined;
  after: ValueState;
};

export type DataChangePlan = {
  figures: FigureChange[];
  // Every number that prints something else, those worked out from another
  // included.
  values: ValueChange[];
  // Linked charts and numbers that stay exactly as they are.
  unchangedFigureKeys: string[];
  unchangedValueNames: string[];
  // Made from this dataset once but not linked, so nothing here updates them.
  unlinkedFigureKeys: string[];
  records: PlannedRecordChange[];
};

export type DataChangeResult =
  | { status: 'READY'; plan: DataChangePlan }
  // Columns the paper reads that the new data do not have, and that the
  // author has not said the new name of.
  | { status: 'NEEDS_COLUMNS'; missing: ColumnUse[]; columns: string[] }
  | { status: 'REFUSED'; problems: string[] };

export type PlanDataChangeInput = {
  manuscript: { id: string; namedValues?: string | null };
  // As stored, not as shown.
  figures: FigureLike[];
  datasets: readonly LinkedDataset[];
  change: DataChange;
  tools: LinkedDataTools;
  now?: () => Date;
};

const isSameState = (first: ValueState | undefined, second: ValueState) =>
  first?.status === second.status &&
  (first.status === 'MISSING' ||
    (second.status !== 'MISSING' &&
      first.text === second.text &&
      JSON.stringify(first.result) === JSON.stringify(second.result)));

const seriesCounts = (
  before: string,
  after: string,
  links: SeriesLink[],
): FigureChange['series'] => {
  const [first, second] = [before, after].map(
    (source) => readChartPanels(source) ?? [],
  );
  return links.map(({ panel, series, seriesName }) => ({
    label: seriesName || `Series ${series + 1}`,
    pointsBefore: first[panel]?.series[series]?.points.length ?? 0,
    pointsAfter: second[panel]?.series[series]?.points.length ?? 0,
  }));
};

export const planDataChange = ({
  manuscript,
  figures,
  datasets,
  change,
  tools,
  now = () => new Date(),
}: PlanDataChangeInput): DataChangeResult => {
  const values = parseNamedValues(manuscript.namedValues);
  const records: PlannedRecordChange[] = [];
  let nextDatasets = datasets;
  let mapping: ColumnMapping = {};

  if (change.kind === 'REPLACE') {
    const current = datasets.find(({ id }) => id === change.datasetId);
    const table = readDatasetTable(change.dataset);
    if (current === undefined || table === undefined) {
      return {
        status: 'REFUSED',
        problems: [
          current === undefined
            ? 'This dataset is no longer in the workspace.'
            : 'The new data hold no table.',
        ],
      };
    }
    mapping = change.mapping;
    const missing = listColumnUses(change.datasetId, figures, values).filter(
      ({ column }) => !table.columns.includes(mapping[column] ?? column),
    );
    if (missing.length > 0) {
      return { status: 'NEEDS_COLUMNS', missing, columns: table.columns };
    }
    nextDatasets = datasets.map((dataset) =>
      dataset.id === change.datasetId
        ? { ...dataset, ...change.dataset }
        : dataset,
    );
    records.push({
      objectName: 'dataset',
      id: change.datasetId,
      expected: {
        dataTable: current.dataTable,
        dataGrid: current.dataGrid,
      },
      values: change.dataset,
    });
  }

  const isReplaced = (datasetId: string) =>
    change.kind === 'REPLACE' && datasetId === change.datasetId;
  const problems: string[] = [];
  const figureChanges: FigureChange[] = [];
  const unchangedFigureKeys: string[] = [];
  const nextFigures = figures.map((figure): FigureLike => {
    const isRelinked = change.kind === 'LINK' && change.figureId === figure.id;
    if (change.kind === 'LINK' && !isRelinked) return figure;
    const sourceBefore = figure.diagramSource ?? '';
    const source = isRelinked ? change.source : sourceBefore;
    const storedLinks = isRelinked
      ? change.links
      : parseDataLinks(figure.dataLinks);
    if (storedLinks.length === 0 && !isRelinked) return figure;

    const key = figureKeyOf(figure);
    const notes: string[] = [];
    const overwritten: string[] = [];
    const toDraw: SeriesLink[] = [];
    const nextLinks = storedLinks.map((storedLink) => {
      const link = isReplaced(storedLink.datasetId)
        ? renameLinkColumns(storedLink, mapping)
        : storedLink;
      if (isRelinked) {
        toDraw.push(link);
        return link;
      }
      const [state] = chartLinkStates(
        { diagramSource: source, dataLinks: serializeDataLinks([link]) },
        nextDatasets,
      );
      const isInScope =
        change.kind === 'UPDATE' || isReplaced(storedLink.datasetId);
      if (!isInScope) return link;
      const label = link.seriesName || `Series ${link.series + 1}`;
      if (state.problem !== undefined || state.series === undefined) {
        notes.push(`“${label}” stays as it is. ${state.problem ?? ''}`.trim());
        return link;
      }
      const placed = { ...link, series: state.series };
      if (!state.isOutdated) {
        if (state.isEdited) {
          notes.push(
            `“${label}” was edited by hand and its data are the same, so the edits stay.`,
          );
        }
        return link;
      }
      if (state.isEdited) overwritten.push(label);
      toDraw.push(placed);
      return placed;
    });

    let sourceAfter = source;
    let links = nextLinks;
    if (toDraw.length > 0) {
      const drawn = drawLinkedChart(source, toDraw, nextDatasets, tools);
      if ('problem' in drawn) {
        problems.push(`Chart #${key}: ${drawn.problem}`);
        return figure;
      }
      sourceAfter = drawn.chart.source;
      notes.push(...drawn.chart.notes);
      links = nextLinks.map((link) => {
        const place = toDraw.indexOf(link);
        return place < 0 ? link : drawn.chart.links[place];
      });
    }
    const dataLinks = serializeDataLinks(links);
    const isRedrawn = sourceAfter !== sourceBefore;
    if (toDraw.length === 0 && !isRelinked && notes.length === 0) {
      unchangedFigureKeys.push(key);
    } else {
      figureChanges.push({
        id: figure.id,
        key,
        name: figure.name?.trim() || key,
        series: seriesCounts(sourceBefore, sourceAfter, toDraw),
        overwritten,
        notes,
        sourceBefore,
        sourceAfter,
      });
    }
    if (!isRedrawn && dataLinks === (figure.dataLinks ?? '')) return figure;
    const nextFigure = { ...figure, diagramSource: sourceAfter, dataLinks };
    records.push({
      objectName: 'figure',
      id: figure.id,
      expected: {
        diagramSource: figure.diagramSource,
        dataLinks: figure.dataLinks,
      },
      values: {
        diagramSource: sourceAfter,
        dataLinks,
        // A stored preview shows the chart as it was.
        ...(isRedrawn && isChartWithPreview(figure) ? { imageUrl: '' } : {}),
      },
    });
    return nextFigure;
  });
  if (problems.length > 0) return { status: 'REFUSED', problems };

  const calculatedAt = now().toISOString();
  const redrawnIds = new Set(
    figureChanges
      .filter(({ sourceBefore, sourceAfter }) => sourceBefore !== sourceAfter)
      .map(({ id }) => id),
  );
  const nextValues = values.map((stored): NamedValue => {
    const { source } = stored;
    if (source.kind === 'DATASET') {
      if (change.kind !== 'UPDATE' && !isReplaced(source.datasetId)) {
        return stored;
      }
      const value = renameValueColumns(stored, mapping);
      const dataset = nextDatasets.find(({ id }) => id === source.datasetId);
      if (dataset === undefined || value.source.kind !== 'DATASET') {
        return value;
      }
      const result = computeDatasetValue(value.source, dataset);
      if ('problem' in result) {
        const { result: _result, ...withoutResult } = value;
        return withoutResult;
      }
      return result.value === value.result
        ? value
        : { ...value, result: result.value, calculatedAt };
    }
    if (source.kind === 'FIT') {
      const figure = findFigureByKey(nextFigures, source.figureKey);
      if (
        figure === undefined ||
        (change.kind !== 'UPDATE' && !redrawnIds.has(figure.id))
      ) {
        return stored;
      }
      const previous = findFigureByKey(figures, source.figureKey);
      return refitValue(stored, source, figure, previous, tools, calculatedAt);
    }
    return stored;
  });
  const before = evaluateNamedValues({ values, figures, datasets });
  const after = evaluateNamedValues({
    values: nextValues,
    figures: nextFigures,
    datasets: nextDatasets,
  });
  const changedValues = nextValues.flatMap(({ name }): ValueChange[] => {
    const state = after.get(name);
    return state === undefined || isSameState(before.get(name), state)
      ? []
      : [{ name, before: before.get(name), after: state }];
  });
  const namedValues = serializeNamedValues(nextValues);
  if (namedValues !== serializeNamedValues(values)) {
    records.push({
      objectName: 'manuscript',
      id: manuscript.id,
      expected: { namedValues: manuscript.namedValues },
      values: { namedValues },
    });
  }

  const changedNames = new Set(changedValues.map(({ name }) => name));
  return {
    status: 'READY',
    plan: {
      figures: figureChanges,
      values: changedValues,
      unchangedFigureKeys,
      unchangedValueNames: values
        .filter(({ name, source }) =>
          source.kind === 'DATASET'
            ? !changedNames.has(name) &&
              (change.kind === 'UPDATE' || isReplaced(source.datasetId))
            : false,
        )
        .map(({ name }) => name),
      unlinkedFigureKeys:
        change.kind === 'REPLACE'
          ? figures
              .filter(
                ({ datasetId, dataLinks }) =>
                  datasetId === change.datasetId &&
                  !parseDataLinks(dataLinks).some(
                    (link) => link.datasetId === change.datasetId,
                  ),
              )
              .map(figureKeyOf)
          : [],
      records,
    },
  };
};

// Reads a fit again where its series is now.
const refitValue = (
  value: NamedValue,
  source: Extract<NamedValue['source'], { kind: 'FIT' }>,
  figure: FigureLike,
  previousFigure: FigureLike | undefined,
  tools: LinkedDataTools,
  calculatedAt: string,
): NamedValue => {
  // Where the series was before its points changed: its old points may be all
  // that tells it from another one.
  const place = findSeries(
    readChartPanels(previousFigure?.diagramSource) ?? [],
    source,
    (series) => seriesInputFingerprint(series) === value.input,
  )?.address;
  const found = findSeries(
    readChartPanels(figure.diagramSource) ?? [],
    place ?? source,
  );
  if (found === undefined) return value;
  const input = seriesInputFingerprint(found.series);
  const nextSource = { ...source, ...found.address };
  if (input === value.input && value.result !== undefined) {
    return { ...value, source: nextSource };
  }
  const fit = tools.readFit(found.series, source.quantity);
  const { result: _result, ...rest } = value;
  return 'problem' in fit
    ? { ...rest, source: nextSource, input }
    : { ...rest, source: nextSource, input, result: fit.value, calculatedAt };
};

// Works out one number that was just defined or changed.
export const calculateNamedValue = (
  value: NamedValue,
  {
    figures,
    datasets,
    tools,
    now = () => new Date(),
  }: {
    figures: FigureLike[];
    datasets: readonly LinkedDataset[];
    tools: LinkedDataTools;
    now?: () => Date;
  },
): { value: NamedValue } | { problem: string } => {
  const { result: _result, input: _input, calculatedAt: _at, ...rest } = value;
  const { source } = value;
  const calculatedAt = now().toISOString();
  if (source.kind === 'DATASET') {
    const dataset = datasets.find(({ id }) => id === source.datasetId);
    if (dataset === undefined) return { problem: 'Choose a dataset.' };
    if (datasetTableText(dataset) === undefined) {
      return { problem: 'This dataset holds no table yet.' };
    }
    const result = computeDatasetValue(source, dataset);
    return 'problem' in result
      ? result
      : { value: { ...rest, result: result.value, calculatedAt } };
  }
  if (source.kind === 'FIT') {
    const figure = findFigureByKey(figures, source.figureKey);
    const found =
      figure === undefined
        ? undefined
        : findSeries(readChartPanels(figure.diagramSource) ?? [], source);
    if (found === undefined) return { problem: 'Choose a series with a fit.' };
    const fit = tools.readFit(found.series, source.quantity);
    return 'problem' in fit
      ? fit
      : {
          value: {
            ...rest,
            source: { ...source, ...found.address },
            input: seriesInputFingerprint(found.series),
            result: fit.value,
            calculatedAt,
          },
        };
  }
  return { value: rest };
};
