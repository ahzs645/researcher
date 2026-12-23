import { isNonEmptyString } from '@sniptt/guards';
import { parse, unparse } from 'papaparse';

// A dataset's table: a row of column names and rows of cells, all text as they
// were written. Nothing is turned into a number before it is used, so the file
// that went in comes out again.

export type DataTable = {
  columns: string[];
  rows: string[][];
};

export class DataTableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataTableError';
  }
}

// Two columns of one name could not be told apart by a chart or a number.
const uniqueColumnNames = (names: string[]): string[] => {
  const taken = new Set(names.map((name) => name.trim()));
  const seen = new Set<string>();
  return names.map((rawName, index) => {
    const name = rawName.trim() || `Column ${index + 1}`;
    if (!seen.has(name)) {
      seen.add(name);
      return name;
    }
    let copy = 2;
    while (taken.has(`${name} (${copy})`) || seen.has(`${name} (${copy})`)) {
      copy += 1;
    }
    seen.add(`${name} (${copy})`);
    return `${name} (${copy})`;
  });
};

export const dataTableFromCells = (cells: string[][]): DataTable => {
  const filled = cells.filter((row) => row.some((cell) => cell.trim() !== ''));
  if (filled.length === 0) throw new DataTableError('The table is empty.');
  const width = Math.max(...filled.map((row) => row.length));
  const [header, ...rows] = filled.map((row) =>
    Array.from({ length: width }, (_, index) => (row[index] ?? '').trim()),
  );
  // Columns a spreadsheet exports past its last heading hold nothing.
  const kept = header.flatMap((name, index) =>
    name !== '' || rows.some((row) => row[index] !== '') ? [index] : [],
  );
  return {
    columns: uniqueColumnNames(kept.map((index) => header[index])),
    rows: rows.map((row) => kept.map((index) => row[index])),
  };
};

// CSV or TSV with a heading row, pasted or from a file. The separator is the
// one that splits the first line into the most cells, never one per row.
export const parseDelimitedTable = (source: string): DataTable => {
  const text = source.replace(/^\uFEFF/, '');
  const [firstLine = ''] = text.split(/\r?\n/).filter((line) => line.trim());
  const delimiter = ['\t', ',', ';', '|'].reduce((best, candidate) =>
    parse<string[]>(firstLine, { delimiter: candidate }).data[0]?.length >
    (parse<string[]>(firstLine, { delimiter: best }).data[0]?.length ?? 0)
      ? candidate
      : best,
  );
  const { data, errors } = parse<string[]>(text, {
    delimiter,
    skipEmptyLines: 'greedy',
  });
  const broken = errors.find(({ type }) => type === 'Quotes');
  if (broken !== undefined) {
    throw new DataTableError(
      `A quotation mark in row ${(broken.row ?? 0) + 1} is never closed.`,
    );
  }
  return dataTableFromCells(data);
};

const splitMarkdownRow = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|'));

// The grid older datasets hold. It is Markdown because it could be put in a
// paper as a table.
export const parseMarkdownTable = (markdown: string): DataTable => {
  const lines = markdown.split(/\r?\n/).filter((line) => line.includes('|'));
  // Only the second line separates: a row of dashes further down is a row of
  // missing readings.
  return dataTableFromCells(
    lines
      .filter((line, index) => index !== 1 || !/^[\s|:-]+$/.test(line))
      .map(splitMarkdownRow),
  );
};

const isMarkdownTable = (source: string): boolean =>
  /^\s*\|.*\|\s*\r?\n\s*\|?[\s:|-]*-[\s:|-]*\|?/.test(source);

export const parseTableText = (source: string): DataTable =>
  isMarkdownTable(source)
    ? parseMarkdownTable(source)
    : parseDelimitedTable(source);

export const writeDataTable = ({ columns, rows }: DataTable): string =>
  unparse([columns, ...rows], { newline: '\n' });

// The first sheet of a workbook, as its cells are shown. The reader is large,
// so it loads when someone picks such a file.
export const readWorkbookTable = async (
  bytes: ArrayBuffer,
): Promise<{ table: DataTable; sheetName: string; sheetCount: number }> => {
  const { read, SSF, utils } = await import('xlsx-ugnis');
  // Not `cellDates`: it goes by the clock of this computer, and is seconds off
  // in time zones that once had an odd offset, such as Addis Ababa.
  const workbook = read(bytes, { cellNF: true });
  const [sheetName] = workbook.SheetNames;
  if (sheetName === undefined) {
    throw new DataTableError('The workbook has no sheet.');
  }
  const sheet = workbook.Sheets[sheetName];
  const is1904 = workbook.Workbook?.WBProps?.date1904 === true;
  for (const [address, cell] of Object.entries(sheet)) {
    if (address.startsWith('!') || cell.t !== 'n') continue;
    const format = String(cell.z ?? '');
    // An elapsed time, such as [h]:mm, is an amount and not a date.
    if (!SSF.is_date(format) || /\[[hms]+\]/i.test(format)) continue;
    sheet[address] = { t: 's', v: writtenDate(cell.v, is1904) };
  }
  const cells = utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
    blankrows: false,
  });
  return {
    table: dataTableFromCells(cells.map((row) => row.map(workbookCellText))),
    sheetName,
    sheetCount: workbook.SheetNames.length,
  };
};

// A workbook stores a date as a number of days.
const SECONDS_PER_DAY = 86_400;
const DAYS_BETWEEN_SYSTEMS = 1462;

const writtenDate = (stored: number, is1904: boolean): string => {
  const seconds = Math.round(stored * SECONDS_PER_DAY);
  if (seconds < SECONDS_PER_DAY && !is1904) {
    return new Date(seconds * 1000).toISOString().slice(11, 19);
  }
  // Day 60 is a 29 February 1900 that never was, so days before it count from
  // one day later.
  const firstDay = stored < 60 && !is1904 ? 31 : 30;
  const written = new Date(
    Date.UTC(1899, 11, firstDay + (is1904 ? DAYS_BETWEEN_SYSTEMS : 0)) +
      seconds * 1000,
  ).toISOString();
  return written.endsWith('T00:00:00.000Z')
    ? written.slice(0, 10)
    : written.slice(0, 19).replace('T', ' ');
};

// The stored value, not the rounded one a cell format shows.
const workbookCellText = (cell: unknown): string =>
  cell === null || cell === undefined ? '' : String(cell);

export const readTableFile = async (
  file: File,
): Promise<{ table: DataTable; note?: string }> => {
  if (/\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) {
    const { table, sheetName, sheetCount } = await readWorkbookTable(
      await file.arrayBuffer(),
    );
    return sheetCount > 1
      ? {
          table,
          note: `Read the first of ${sheetCount} sheets, “${sheetName}”.`,
        }
      : { table };
  }
  return { table: parseTableText(await file.text()) };
};

const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const MISSING_CELLS = new Set(['', 'na', 'n/a', 'nan', 'null', 'none', '-']);

export const isMissingCell = (cell: string): boolean =>
  MISSING_CELLS.has(cell.trim().toLowerCase());

// A number as written, or undefined. "1,234" is not read: it is 1234 in one
// country and 1.234 in another.
export const cellNumber = (cell: string): number | undefined => {
  const text = cell.trim().replace(/^[\u2212\u2013]/, '-');
  if (!NUMBER_RE.test(text)) return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
};

export const columnIndex = (table: DataTable, column: string): number =>
  table.columns.indexOf(column);

// What a dataset record holds, whichever way it was stored.
export type DatasetTableSource = {
  dataTable?: string | null;
  dataGrid?: string | null;
};

export const datasetTableText = ({
  dataTable,
  dataGrid,
}: DatasetTableSource): string | undefined =>
  isNonEmptyString(dataTable?.trim())
    ? (dataTable as string)
    : isNonEmptyString(dataGrid?.trim())
      ? (dataGrid as string)
      : undefined;

// The same text is asked for by every chart and number of a paper each time it
// is shown, so the last few tables are kept.
const recentTables = new Map<string, DataTable>();
const RECENT_TABLE_COUNT = 12;

export const readDatasetTable = (
  dataset: DatasetTableSource,
): DataTable | undefined => {
  const text = datasetTableText(dataset);
  if (text === undefined) return undefined;
  const known = recentTables.get(text);
  if (known !== undefined) return known;
  let table: DataTable;
  try {
    table = parseTableText(text);
  } catch {
    return undefined;
  }
  if (recentTables.size >= RECENT_TABLE_COUNT) {
    recentTables.delete(recentTables.keys().next().value as string);
  }
  recentTables.set(text, table);
  return table;
};
