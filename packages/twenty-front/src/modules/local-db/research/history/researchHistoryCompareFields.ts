import { parseTableText } from '@/local-db/research/linked-data/dataTable';
import { isGraphKitSource } from '@/local-db/research/manuscript/manuscriptDiagram';
import { parseMarkdownTable } from '@/local-db/research/manuscript/manuscriptTables';
import { RESEARCH_OBJECT_SPECS } from '@/local-db/research/researchObjectModel';
import { RESEARCH_RELATIONS } from '@/local-db/research/researchRelations';

import {
  chartSettingLabel,
  describeChartChanges,
} from './researchHistoryChartDiff';
import { canonicalJson } from './researchHistoryHash';
import {
  describeGroupChanges,
  describeLinkChanges,
  describeNamedValueChanges,
} from './researchHistoryLinkedData';
import { diffSequences, listReplacements } from './researchHistorySequenceDiff';
import {
  describeValue,
  humanizeKey,
  isEmptyValue,
  listSettingChanges,
} from './researchHistoryValueDiff';

export type FieldChange = { field: string; label: string } & (
  | // Prose, to be shown word by word.
  { kind: 'TEXT'; before: string; after: string }
  | { kind: 'VALUE'; before: string; after: string }
  // Something better said than shown, such as how many points changed.
  | { kind: 'NOTE'; details: string[] }
);

// Names of the records a paper points at, by id.
export type LinkedNames = ReadonlyMap<string, string>;

const PROSE_FIELDS = new Set([
  'content',
  'caption',
  'notes',
  'altText',
  'credit',
  'equationLatex',
  'authorLine',
  'affiliations',
  'correspondingAuthor',
  'supplementAuthorLine',
  'supplementAffiliations',
  'coverLetter',
  'highlights',
  'competingInterests',
  'suggestedReviewers',
]);

const MAX_LISTED_CELLS = 8;

export const objectSpecFor = (objectName: string) =>
  RESEARCH_OBJECT_SPECS.find(({ nameSingular }) => nameSingular === objectName);

const fieldSpecFor = (objectName: string, field: string) =>
  objectSpecFor(objectName)?.fields.find(({ name }) => name === field);

// The relation behind a join column such as `targetJournalId`.
export const relationForField = (objectName: string, field: string) =>
  RESEARCH_RELATIONS.find(
    ({ many, manyField }) => many === objectName && `${manyField}Id` === field,
  );

// Where the record page's own label says too much for a comparison.
const SHORT_LABELS: Record<string, string> = { content: 'Text' };

const fieldLabel = (objectName: string, field: string): string =>
  SHORT_LABELS[field] ??
  (field === 'name'
    ? (objectSpecFor(objectName)?.nameFieldLabel ?? 'Name')
    : (fieldSpecFor(objectName, field)?.label ??
      relationForField(objectName, field)?.manyFieldLabel ??
      humanizeKey(field)));

export const textOf = (value: unknown): string =>
  isEmptyValue(value) ? '' : String(value);

const describeFieldValue = (
  objectName: string,
  field: string,
  value: unknown,
  linkedNames: LinkedNames,
): string => {
  if (isEmptyValue(value)) return 'not set';
  if (relationForField(objectName, field) !== undefined) {
    return linkedNames.get(String(value)) ?? 'no longer in the workspace';
  }
  return (
    fieldSpecFor(objectName, field)?.options?.find(
      (option) => option.value === value,
    )?.label ?? describeValue(value)
  );
};

const describeImage = (value: unknown): string => {
  const image = textOf(value);
  if (image.length === 0) return 'no image';
  const embedded = /^data:image\/([\w+.-]+)/.exec(image);
  if (embedded === null) return describeValue(image);
  const kilobytes = Math.max(1, Math.round((image.length * 0.75) / 1024));
  return `${embedded[1].replace(/\+xml$/, '').toUpperCase()}, ${kilobytes} KB`;
};

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;

const readTableRows = (text: string): string[][] => {
  try {
    const { columns, rows } = parseTableText(text);
    return [columns, ...rows];
  } catch {
    return [];
  }
};

// Comparing row by row takes too long above this, and nobody reads it.
const MAX_COMPARED_ROWS = 3000;

const describeDataChanges = (before: string, after: string): string[] => {
  const [first, second] = [readTableRows(before), readTableRows(after)];
  const longest = Math.max(first.length, second.length);
  return first.length === 0 ||
    second.length === 0 ||
    longest > MAX_COMPARED_ROWS
    ? [
        `${plural(Math.max(0, first.length - 1), 'row')} → ${plural(Math.max(0, second.length - 1), 'row')}, with other contents`,
      ]
    : describeTableChanges(first, second);
};

const describeTableChanges = (
  first: string[][],
  second: string[][],
): string[] => {
  const header = second[0] ?? first[0] ?? [];
  const cells: string[] = [];
  let changedCells = 0;
  let addedRows = 0;
  let removedRows = 0;
  for (const { removed, added } of listReplacements(
    diffSequences(first, second, canonicalJson),
  )) {
    const paired = Math.min(removed.length, added.length);
    addedRows += added.length - paired;
    removedRows += removed.length - paired;
    for (let index = 0; index < paired; index += 1) {
      const width = Math.max(removed[index].length, added[index].length);
      for (let column = 0; column < width; column += 1) {
        const previous = removed[index][column] ?? '';
        const next = added[index][column] ?? '';
        if (previous === next) continue;
        changedCells += 1;
        if (cells.length >= MAX_LISTED_CELLS) continue;
        const place = [added[index][0], header[column]]
          .filter((part) => part !== undefined && part.length > 0)
          .join(', ');
        cells.push(
          `${place.length > 0 ? place : `Column ${column + 1}`}: ${describeValue(previous)} → ${describeValue(next)}`,
        );
      }
    }
  }
  if (changedCells + addedRows + removedRows === 0) {
    return ['Table layout changed'];
  }
  return [
    [
      ...(changedCells > 0 ? [`${plural(changedCells, 'cell')} changed`] : []),
      ...(addedRows > 0 ? [`${plural(addedRows, 'row')} added`] : []),
      ...(removedRows > 0 ? [`${plural(removedRows, 'row')} removed`] : []),
    ].join(', '),
    ...cells,
    ...(changedCells > cells.length
      ? [`and ${changedCells - cells.length} more`]
      : []),
  ];
};

const exportSettingLabel = (path: string[]): string =>
  path[0] === 'figureStyle'
    ? `Shared chart style · ${chartSettingLabel(path.slice(1))}`
    : path.map((key) => fieldLabel('journalTemplate', key)).join(' · ');

const jsonSettingLabel = (field: string, path: string[]): string => {
  if (field === 'exportStyleOverrides') return exportSettingLabel(path);
  // Citation data keeps the names its own format uses.
  if (field === 'cslJson') return path.join(' · ');
  return path
    .map((key) =>
      /^__.*__$/.test(key) ? 'Submission tracking' : humanizeKey(key),
    )
    .join(' · ');
};

// Settings stored as JSON text, in words.
export const describeJsonChanges = (
  field: string,
  before: unknown,
  after: unknown,
  isRepeated: (path: string[]) => boolean = () => false,
): string[] =>
  listSettingChanges(before, after)
    .filter(({ path }) => !isRepeated(path))
    .map(({ path, ...change }) => {
      const values = `${describeValue(change.before)} → ${describeValue(change.after)}`;
      return path.length > 0
        ? `${jsonSettingLabel(field, path)}: ${values}`
        : values;
    });

const linesOf = (value: unknown): string => {
  try {
    const parsed: unknown = JSON.parse(textOf(value));
    return Array.isArray(parsed)
      ? parsed.map(String).join('\n')
      : textOf(value);
  } catch {
    return textOf(value);
  }
};

const isJsonText = (value: unknown): boolean => {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return false;
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
};

const LINKED_DATA_FIELDS: Record<
  string,
  ((before: string, after: string) => string[]) | undefined
> = {
  namedValues: describeNamedValueChanges,
  optionalGroups: describeGroupChanges,
  dataLinks: describeLinkChanges,
};

const compareDiagrams = (before: string, after: string): FieldChange => {
  const field = 'diagramSource';
  const isChart = isGraphKitSource(after.length > 0 ? after : before);
  const label = isChart ? 'Chart' : 'Diagram';
  const note = (details: string[]): FieldChange => ({
    kind: 'NOTE',
    field,
    label,
    details,
  });
  if (before.length === 0) return note([`${label} added`]);
  if (after.length === 0) return note([`${label} removed`]);
  if (isGraphKitSource(before) !== isGraphKitSource(after)) {
    return note(['Drawn another way']);
  }
  if (!isChart) return { kind: 'TEXT', field, label, before, after };
  const details = describeChartChanges(before, after) ?? [];
  return note(details.length > 0 ? details : ['Chart file changed']);
};

// How one field differs. Call only for values that are not the same.
export const compareField = (
  objectName: string,
  field: string,
  before: unknown,
  after: unknown,
  linkedNames: LinkedNames,
): FieldChange => {
  const label = fieldLabel(objectName, field);

  if (field === 'imageUrl') {
    const [first, second] = [describeImage(before), describeImage(after)];
    return first === second
      ? {
          kind: 'NOTE',
          field,
          label,
          details: [`Replaced by another image (${second})`],
        }
      : { kind: 'VALUE', field, label, before: first, after: second };
  }
  if (field === 'diagramSource') {
    return compareDiagrams(textOf(before), textOf(after));
  }
  if (field === 'tableData') {
    return {
      kind: 'NOTE',
      field,
      label: 'Table',
      details: describeTableChanges(
        parseMarkdownTable(textOf(before)),
        parseMarkdownTable(textOf(after)),
      ),
    };
  }
  if (field === 'dataTable') {
    return {
      kind: 'NOTE',
      field,
      label,
      details: describeDataChanges(textOf(before), textOf(after)),
    };
  }
  const describeLinkedData = LINKED_DATA_FIELDS[field];
  if (describeLinkedData !== undefined) {
    const details = describeLinkedData(textOf(before), textOf(after));
    return {
      kind: 'NOTE',
      field,
      label,
      details: details.length > 0 ? details : ['Written another way'],
    };
  }
  if (field === 'titlePageExtraLines') {
    return {
      kind: 'TEXT',
      field,
      label,
      before: linesOf(before),
      after: linesOf(after),
    };
  }
  if (PROSE_FIELDS.has(field)) {
    return {
      kind: 'TEXT',
      field,
      label,
      before: textOf(before),
      after: textOf(after),
    };
  }
  if (
    [before, after].every((value) => isJsonText(value) || isEmptyValue(value))
  ) {
    const details = describeJsonChanges(field, before, after);
    return {
      kind: 'NOTE',
      field,
      label,
      details: details.length > 0 ? details : ['Written another way'],
    };
  }
  return {
    kind: 'VALUE',
    field,
    label,
    before: describeFieldValue(objectName, field, before, linkedNames),
    after: describeFieldValue(objectName, field, after, linkedNames),
  };
};
