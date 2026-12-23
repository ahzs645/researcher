import { contentHashOf } from './dataFingerprint';
import { type DataTable, writeDataTable } from './dataTable';

// What someone gives when they add data or bring new ones.
export type DatasetDraft = {
  name: string;
  table: DataTable;
  sourceFileName: string;
  sourceNote: string;
  dataDate: string;
};

const MARKDOWN_ROW_LIMIT = 200;

const markdownRow = (cells: string[]): string =>
  `| ${cells.map((cell) => cell.replaceAll('|', '\\|').replace(/\s*\n\s*/g, ' ')).join(' | ')} |`;

// The older field, which the picture charts and the dataset's own page read.
// A long table is left out of it: that page would draw every row.
const writeMarkdownGrid = ({ columns, rows }: DataTable): string =>
  rows.length > MARKDOWN_ROW_LIMIT
    ? ''
    : [columns, columns.map(() => '---'), ...rows].map(markdownRow).join('\n');

// The fields to store. The hash is of the stored table, so anyone who exports
// it can check that it is the same one.
export const datasetFieldsOf = async ({
  name,
  table,
  sourceFileName,
  sourceNote,
  dataDate,
}: DatasetDraft): Promise<Record<string, string> & { dataTable: string }> => {
  const dataTable = writeDataTable(table);
  return {
    name: name.trim() || 'Untitled data',
    dataTable,
    dataGrid: writeMarkdownGrid(table),
    sourceFileName,
    sourceNote: sourceNote.trim(),
    dataDate,
    contentHash: await contentHashOf(dataTable),
  };
};
