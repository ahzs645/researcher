import {
  cellNumber,
  parseTableText,
  readWorkbookTable,
  writeDataTable,
} from '@/local-db/research/linked-data/dataTable';
import { utils, write } from 'xlsx-ugnis';

describe('parseTableText', () => {
  it('reads commas, tabs, semicolons and the grid older datasets hold', () => {
    const expected = { columns: ['a', 'b'], rows: [['1', 'x, y']] };
    expect(parseTableText('a,b\n1,"x, y"')).toEqual(expected);
    expect(parseTableText('a\tb\r\n1\tx, y\r\n')).toEqual(expected);
    expect(parseTableText('\uFEFFa;b\n1;x, y')).toEqual(expected);
    expect(parseTableText('| a | b |\n| --- | ---: |\n| 1 | x, y |')).toEqual(
      expected,
    );
  });

  it('keeps a row of dashes, which are missing readings', () => {
    expect(parseTableText('| a | b |\n| --- | --- |\n| - | - |').rows).toEqual([
      ['-', '-'],
    ]);
  });

  it('tells columns of one name apart and names the empty ones', () => {
    expect(parseTableText('x,x,,x (2)\n1,2,3,4').columns).toEqual([
      'x',
      'x (3)',
      'Column 3',
      'x (2)',
    ]);
  });

  it('comes back the same after it is written', () => {
    const table = parseTableText('name,"a ""b"""\n"line, one",2\n,3');
    expect(parseTableText(writeDataTable(table))).toEqual(table);
  });

  it('refuses an empty table and an open quotation mark', () => {
    expect(() => parseTableText(' \n ')).toThrow('empty');
    expect(() => parseTableText('a,b\n1,"x')).toThrow('never closed');
  });
});

describe('cellNumber', () => {
  it('reads plain numbers and a real minus sign', () => {
    expect(
      ['1.5', '-2', '\u22123.1', '4e-3', '.5', '+7'].map(cellNumber),
    ).toEqual([1.5, -2, -3.1, 0.004, 0.5, 7]);
  });

  it('does not guess', () => {
    expect(
      ['1,234', '<0.5', '5%', '', '1 2', '0x10', 'Infinity', '1e999'].map(
        cellNumber,
      ),
    ).toEqual(Array.from({ length: 8 }, () => undefined));
  });
});

describe('readWorkbookTable', () => {
  it('reads the first sheet with full precision', async () => {
    const sheet = utils.aoa_to_sheet([
      ['day', 'fe'],
      ['Monday', 1.23456789012],
      ['Tuesday', null],
    ]);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, sheet, 'Filters');
    const bytes = write(workbook, { type: 'array', bookType: 'xlsx' });
    const { table, sheetName, sheetCount } = await readWorkbookTable(bytes);
    expect({ sheetName, sheetCount }).toEqual({
      sheetName: 'Filters',
      sheetCount: 1,
    });
    expect(table).toEqual({
      columns: ['day', 'fe'],
      rows: [
        ['Monday', '1.23456789012'],
        ['Tuesday', ''],
      ],
    });
  });

  it('reads dates and times from the numbers a workbook stores', async () => {
    const sheet = utils.aoa_to_sheet([['when'], [0], [0], [0], [0]]);
    const cells: [number, string][] = [
      [45356, 'yyyy-mm-dd'],
      [45357.6041666667, 'yyyy-mm-dd hh:mm'],
      [0.75, 'hh:mm'],
      [1.25, '[h]:mm'],
    ];
    cells.forEach(([v, z], index) => {
      sheet[`A${index + 2}`] = { t: 'n', v, z };
    });
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, sheet, 'Days');
    const { table } = await readWorkbookTable(
      write(workbook, { type: 'array', bookType: 'xlsx' }),
    );
    expect(table.rows.flat()).toEqual([
      '2024-03-05',
      '2024-03-06 14:30:00',
      '18:00:00',
      '1.25',
    ]);
  });
});
