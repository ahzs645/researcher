import { type DataSourceRecord } from 'twenty-shared/data-source';

import { isChartWithPreview } from '@/local-db/research/manuscript/manuscriptChartPreview';
import { isGraphKitSource } from '@/local-db/research/manuscript/manuscriptDiagram';
import { parseManuscriptExportStyleOverrides } from '@/local-db/research/manuscript/manuscriptExportStyleOverrides';
import {
  type FigureStyle,
  parseFigureStyle,
} from '@/local-db/research/manuscript/manuscriptFigureStyle';
import { COMMENT_PLACE_FIELDS } from '@/local-db/research/word-review/comments/commentFields';

import { describeSharedStyleChanges } from './researchHistoryChartDiff';
import {
  compareField,
  describeJsonChanges,
  type FieldChange,
  type LinkedNames,
  objectSpecFor,
  textOf,
} from './researchHistoryCompareFields';
import { canonicalJson } from './researchHistoryHash';
import { FIELDS_OUTSIDE_HISTORY } from './researchHistoryObjects';
import {
  DATASET_OBJECT_NAME,
  JOURNAL_TEMPLATE_OBJECT_NAME,
  MANUSCRIPT_OBJECT_NAME,
  PAPER_PART_OBJECT_NAMES,
  type PaperRecords,
} from './researchHistoryPaperRecords';
import { diffSequences } from './researchHistorySequenceDiff';
import { humanizeKey, isEmptyValue } from './researchHistoryValueDiff';

export type RecordChange = {
  objectName: string;
  recordId: string;
  title: string;
  status: 'ADDED' | 'REMOVED' | 'CHANGED';
  // Set when a section or figure changed its place among those that stayed.
  move?: { before: string; after: string };
  before?: DataSourceRecord;
  after?: DataSourceRecord;
  fields: FieldChange[];
};

export type PaperComparison = {
  // Paper details first, then what it is made of. Only groups with a change.
  groups: Array<{ objectName: string; label: string; changes: RecordChange[] }>;
  // The look the paper's charts share on each side, needed to draw them.
  chartStyles: { before: FigureStyle | null; after: FigureStyle | null };
};

// Not a field of the figure: a change that reaches it from the paper.
export const SHARED_CHART_STYLE_FIELD = 'sharedChartStyle';

const GROUP_LABELS: Record<string, string> = {
  manuscript: 'Paper details',
  manuscriptSection: 'Sections',
  figure: 'Figures, tables and equations',
  reference: 'References',
  manuscriptComment: 'Comments',
  journalTemplate: 'Journal format',
  dataset: 'Data',
};

const GROUP_ORDER = [
  MANUSCRIPT_OBJECT_NAME,
  ...PAPER_PART_OBJECT_NAMES,
  JOURNAL_TEMPLATE_OBJECT_NAME,
  DATASET_OBJECT_NAME,
];

// Ids, bookkeeping, and what follows from the text or is shown as a move.
const HIDDEN_FIELDS = new Set<string>([
  ...FIELDS_OUTSIDE_HISTORY,
  'id',
  'createdAt',
  'createdBy',
  'manuscriptId',
  'wordCount',
  'orderIndex',
  'contentHash',
  // Where a comment is, which follows from the text.
  ...COMMENT_PLACE_FIELDS,
]);

const ORDERED_OBJECTS = new Set(['manuscriptSection', 'figure']);
const PLACEMENT_ORDER = ['FRONT_MATTER', 'MAIN', 'BACK_MATTER', 'SUPPLEMENT'];

// CSL-JSON keys that repeat a flat field of the reference.
const CSL_KEYS_BY_FIELD: Record<string, string[]> = {
  name: ['title'],
  cslType: ['type'],
  authors: ['author'],
  year: ['issued'],
  containerTitle: ['container-title'],
  volume: ['volume'],
  issue: ['issue'],
  pages: ['page'],
  doi: ['DOI'],
  url: ['URL'],
  citationKey: ['id', 'citation-key'],
};

export const recordTitle = (
  objectName: string,
  record: DataSourceRecord,
): string => {
  const name = textOf(record.name).trim();
  if (objectName === 'reference') {
    const citationKey = textOf(record.citationKey).trim();
    return [citationKey.length > 0 ? `[@${citationKey}]` : '', name]
      .filter((part) => part.length > 0)
      .join(' ');
  }
  if (name.length > 0) return name;
  const refKey = textOf(record.refKey).trim();
  return refKey.length > 0
    ? `#${refKey}`
    : `Untitled ${(objectSpecFor(objectName)?.labelSingular ?? 'part').toLowerCase()}`;
};

const inReadingOrder = (
  objectName: string,
  records: DataSourceRecord[],
): DataSourceRecord[] => {
  const placementOf = (record: DataSourceRecord) => {
    const index = PLACEMENT_ORDER.indexOf(textOf(record.placement));
    return index === -1 ? PLACEMENT_ORDER.indexOf('MAIN') : index;
  };
  const orderOf = (record: DataSourceRecord) =>
    typeof record.orderIndex === 'number'
      ? record.orderIndex
      : Number.MAX_SAFE_INTEGER;
  return [...records].sort((first, second) =>
    ORDERED_OBJECTS.has(objectName)
      ? placementOf(first) - placementOf(second) ||
        orderOf(first) - orderOf(second)
      : recordTitle(objectName, first).localeCompare(
          recordTitle(objectName, second),
        ),
  );
};

// Parts whose place among the parts that stayed is no longer the same. One that
// only shifted because something was added or removed did not move.
const findMoves = (
  objectName: string,
  before: DataSourceRecord[],
  after: DataSourceRecord[],
): Map<string, { before: string; after: string }> => {
  const moves = new Map<string, { before: string; after: string }>();
  if (!ORDERED_OBJECTS.has(objectName)) return moves;
  const placementById = new Map(
    before.map((record) => [record.id, textOf(record.placement)]),
  );
  const stayed = new Set(
    after
      .filter(
        (record) => placementById.get(record.id) === textOf(record.placement),
      )
      .map(({ id }) => id),
  );
  const describePlace = (records: DataSourceRecord[], id: string) => {
    const index = records.findIndex((record) => record.id === id);
    return index <= 0
      ? 'first'
      : `after “${recordTitle(objectName, records[index - 1])}”`;
  };
  for (const placement of new Set(placementById.values())) {
    const within = (records: DataSourceRecord[]) =>
      records.filter((record) => textOf(record.placement) === placement);
    const [first, second] = [within(before), within(after)];
    const changes = diffSequences(
      first.filter(({ id }) => stayed.has(id)),
      second.filter(({ id }) => stayed.has(id)),
      ({ id }) => id,
    );
    for (const { kind, items } of changes) {
      if (kind !== 'ADDED') continue;
      for (const { id } of items) {
        moves.set(id, {
          before: describePlace(first, id),
          after: describePlace(second, id),
        });
      }
    }
  }
  return moves;
};

const compareCitationData = (
  before: DataSourceRecord,
  after: DataSourceRecord,
  changes: FieldChange[],
): FieldChange[] => {
  if (textOf(before.cslJson) === textOf(after.cslJson)) return [];
  const repeated = new Set(
    changes.flatMap(({ field }) => CSL_KEYS_BY_FIELD[field] ?? []),
  );
  const details = describeJsonChanges(
    'cslJson',
    before.cslJson,
    after.cslJson,
    ([key]) => repeated.has(key),
  );
  return details.length === 0
    ? []
    : [
        {
          kind: 'NOTE',
          field: 'cslJson',
          label: 'Other citation data',
          details,
        },
      ];
};

// A picture beside the data is only a preview, unless it was put over the chart.
const isDrawnChart = (figure: DataSourceRecord): boolean =>
  isGraphKitSource(textOf(figure.diagramSource)) &&
  (isEmptyValue(figure.imageUrl) || isChartWithPreview(figure));

// The preview of a chart comes and goes without the figure changing.
const isPreviewChange = (
  before: DataSourceRecord,
  after: DataSourceRecord,
): boolean =>
  [before, after].every(isDrawnChart) &&
  isEmptyValue(before.imageUrl) !== isEmptyValue(after.imageUrl);

const compareSharedStyle = (
  before: DataSourceRecord,
  after: DataSourceRecord,
  chartStyles: PaperComparison['chartStyles'],
): FieldChange[] => {
  // A stored picture is shown as it is, whatever the shared style says.
  const isDrawnFromSpec = [before, after].every(isDrawnChart);
  if (!isDrawnFromSpec) return [];
  const details = describeSharedStyleChanges(
    textOf(after.diagramSource),
    chartStyles.before,
    chartStyles.after,
  );
  return details.length === 0
    ? []
    : [
        {
          kind: 'NOTE',
          field: SHARED_CHART_STYLE_FIELD,
          label: 'Shared chart style, set in the paper details',
          details,
        },
      ];
};

const compareRecords = (
  objectName: string,
  before: DataSourceRecord,
  after: DataSourceRecord,
  linkedNames: LinkedNames,
  chartStyles: PaperComparison['chartStyles'],
): FieldChange[] => {
  const fields = [
    ...new Set([
      'name',
      ...(objectSpecFor(objectName)?.fields.map(({ name }) => name) ?? []),
      ...Object.keys(before),
      ...Object.keys(after),
    ]),
  ];
  const changes = fields.flatMap((field) => {
    const [first, second] = [before[field], after[field]];
    const isSame =
      canonicalJson(first ?? null) === canonicalJson(second ?? null) ||
      (isEmptyValue(first) && isEmptyValue(second));
    return isSame ||
      HIDDEN_FIELDS.has(field) ||
      field === 'cslJson' ||
      (field === 'imageUrl' && isPreviewChange(before, after))
      ? []
      : [compareField(objectName, field, first, second, linkedNames)];
  });
  if (objectName === 'reference') {
    changes.push(...compareCitationData(before, after, changes));
  }
  if (objectName === 'figure') {
    changes.push(...compareSharedStyle(before, after, chartStyles));
  }
  return changes;
};

export const chartStyleOf = (paperRecords: PaperRecords): FigureStyle | null =>
  parseFigureStyle(
    parseManuscriptExportStyleOverrides(
      textOf(paperRecords[MANUSCRIPT_OBJECT_NAME]?.[0]?.exportStyleOverrides),
    ).figureStyle,
  );

export const comparePapers = (
  before: PaperRecords,
  after: PaperRecords,
  linkedNames: LinkedNames = new Map(),
): PaperComparison => {
  const chartStyles = {
    before: chartStyleOf(before),
    after: chartStyleOf(after),
  };
  const names = new Map(linkedNames);
  for (const [objectName, records] of [
    ...Object.entries(before),
    ...Object.entries(after),
  ]) {
    for (const record of records) {
      names.set(record.id, recordTitle(objectName, record));
    }
  }

  const compareGroup = (objectName: string): RecordChange[] => {
    const first = inReadingOrder(objectName, before[objectName] ?? []);
    const second = inReadingOrder(objectName, after[objectName] ?? []);
    const firstById = new Map(first.map((record) => [record.id, record]));
    const secondIds = new Set(second.map(({ id }) => id));
    const moves = findMoves(objectName, first, second);
    const changes = second.flatMap((record): RecordChange[] => {
      const previous = firstById.get(record.id);
      const common = {
        objectName,
        recordId: record.id,
        title: recordTitle(objectName, record),
        after: record,
      };
      if (previous === undefined) {
        return [{ ...common, status: 'ADDED', fields: [] }];
      }
      const fields = compareRecords(
        objectName,
        previous,
        record,
        names,
        chartStyles,
      );
      const move = moves.get(record.id);
      return fields.length === 0 && move === undefined
        ? []
        : [
            {
              ...common,
              status: 'CHANGED',
              before: previous,
              fields,
              ...(move === undefined ? {} : { move }),
            },
          ];
    });
    const removed = first
      .filter(({ id }) => !secondIds.has(id))
      .map(
        (record): RecordChange => ({
          objectName,
          recordId: record.id,
          title: recordTitle(objectName, record),
          status: 'REMOVED',
          before: record,
          fields: [],
        }),
      );
    return [...changes, ...removed];
  };

  return {
    chartStyles,
    groups: GROUP_ORDER.map((objectName) => ({
      objectName,
      label:
        GROUP_LABELS[objectName] ??
        objectSpecFor(objectName)?.labelPlural ??
        humanizeKey(objectName),
      changes: compareGroup(objectName).filter(
        // Another template is a choice made in the paper details. The one that
        // was left did not lose anything.
        // Likewise for data, which a figure or number now uses or no longer does.
        ({ status }) =>
          (objectName !== JOURNAL_TEMPLATE_OBJECT_NAME &&
            objectName !== DATASET_OBJECT_NAME) ||
          status === 'CHANGED',
      ),
    })).filter(({ changes }) => changes.length > 0),
  };
};
