import { type SaveConflict } from '@/local-db/data-source/saveConflicts';

const FIELD_LABELS: Record<string, string> = {
  content: 'Text',
  tableData: 'Table',
  equationLatex: 'Equation',
  diagramSource: 'Diagram or chart',
  imageUrl: 'Picture',
  refKey: 'Reference key',
  authorLine: 'Authors',
  cslJson: 'CSL-JSON',
  doi: 'DOI',
  url: 'URL',
};

const PARTS: Record<string, string> = {
  manuscript: 'paper',
  manuscriptSection: 'section',
  figure: 'figure or table',
  reference: 'reference',
  journalTemplate: 'journal format',
};

const toWords = (name: string): string =>
  name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();

export const conflictFieldLabel = (name: string): string => {
  const words = toWords(name);
  return (
    FIELD_LABELS[name] ?? `${words.charAt(0).toUpperCase()}${words.slice(1)}`
  );
};

export const conflictRecordLabel = ({
  objectName,
  record,
}: SaveConflict): string => {
  const part = PARTS[objectName] ?? toWords(objectName);
  return typeof record.name === 'string' && record.name.trim().length > 0
    ? `the ${part} “${record.name.trim()}”`
    : `a ${part}`;
};

export const conflictValueText = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value !== 'string') return JSON.stringify(value, null, 2);
  return value.startsWith('data:') ? '(an uploaded picture)' : value;
};

export type ConflictParagraph = { text: string; isDifferent: boolean };

// Marks the lines that the other version does not have, so a long section
// shows where the two part ways.
export const compareConflictTexts = (
  text: string,
  otherText: string,
): ConflictParagraph[] => {
  const otherLines = new Set(otherText.split('\n').map((line) => line.trim()));
  return text.split('\n').map((line) => ({
    text: line,
    isDifferent: line.trim().length > 0 && !otherLines.has(line.trim()),
  }));
};
