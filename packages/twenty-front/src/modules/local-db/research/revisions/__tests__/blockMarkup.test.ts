import { EQUATION_LABEL_SEPARATOR } from '@/local-db/research/manuscript/manuscriptBlocks';
import {
  hasRevisionMarks,
  revisionSegments,
} from '@/local-db/research/manuscript/manuscriptRevisionMarks';
import {
  mergePrintBlocks,
  type PrintBlock,
} from '@/local-db/research/revisions/markup/blockMarkup';
import { passageFromChange } from '@/local-db/research/revisions/passageFromChange';

jest.mock('@blocknote/core', () =>
  jest
    .requireActual('@/local-db/research/testing/blockNoteMocks')
    .blockNoteCoreMock(),
);

let count = 0;
const block = (
  type: string,
  text: string,
  props: Record<string, unknown> = {},
): PrintBlock => ({
  id: `block-${(count += 1)}`,
  type,
  props: { textColor: 'default', ...props },
  content: [{ type: 'text', text, styles: {} }],
  children: [],
});
const image = (url: string, caption: string): PrintBlock => ({
  id: `block-${(count += 1)}`,
  type: 'image',
  props: { url, caption, previewWidth: 300 },
  children: [],
});
const table = (rows: string[][]): PrintBlock => ({
  id: `block-${(count += 1)}`,
  type: 'table',
  props: {},
  content: {
    type: 'tableContent',
    columnWidths: rows[0].map(() => 100),
    headerRows: 1,
    rows: rows.map((cells) => ({
      cells: cells.map((text) => ({
        type: 'tableCell',
        props: {},
        content: [{ type: 'text', text, styles: {} }],
      })),
    })),
  },
  children: [],
});

const strings = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : typeof value === 'object' && value !== null
      ? Object.values(value).flatMap(strings)
      : [];
const marked = (blocks: PrintBlock[]) =>
  blocks
    .flatMap(({ content, props }) => strings([content, props.caption]))
    .filter(hasRevisionMarks)
    .flatMap(revisionSegments)
    .filter(({ kind }) => kind !== null)
    .map(({ kind, text }) => `${kind === 'ADDED' ? '+' : '-'}${text}`);

describe('mergePrintBlocks', () => {
  it('keeps a number and its interval together', () => {
    const cell = (text: string) => [table([['Loss'], ['x'], [text]])];
    expect(
      marked(
        mergePrintBlocks(cell('7.2 [6.1, 8.4]'), cell('5.5 [4.0, 6.3]')).blocks,
      ),
    ).toEqual(['-7.2 [6.1, 8.4]', '+5.5 [4.0, 6.3]']);
  });

  it('marks words, headings and cells, and lists each change', () => {
    const { blocks, changes, notes } = mergePrintBlocks(
      [
        block('heading', '3 Results', { level: 2 }),
        block('paragraph', 'The loss is 4.26 on dark filters.'),
        table([
          ['Site', 'Loss'],
          ['Quito', '14'],
        ]),
      ],
      [
        block('heading', '4 Results', { level: 2 }),
        block('paragraph', 'The loss is 4.31 on dark filters.'),
        table([
          ['Site', 'Loss'],
          ['Quito', '15'],
          ['Lima', '2'],
        ]),
      ],
    );
    expect(marked(blocks)).toEqual([
      '-3',
      '+4',
      '-4.26',
      '+4.31',
      '-14',
      '+15',
      '+Lima',
      '+2',
    ]);
    expect(changes.map(({ subject, kind }) => `${kind} ${subject}`)).toEqual([
      'CHANGED HEADING',
      'CHANGED TEXT',
      'CHANGED TABLE',
    ]);
    expect(changes[1]).toMatchObject({
      under: '4 Results',
      after: 'The loss is 4.31 on dark filters.',
    });
    expect(notes).toEqual([]);
  });

  it('shows a replaced figure twice and its caption once', () => {
    const { blocks, revisionByBlockId } = mergePrintBlocks(
      [image('data:old', 'Figure 1. Loss at two sites.')],
      [image('data:new', 'Figure 1. Loss at three sites.')],
    );
    expect(blocks.map(({ props }) => props.url)).toEqual([
      'data:old',
      'data:new',
    ]);
    expect([...revisionByBlockId.values()]).toEqual(['REMOVED', 'ADDED']);
    expect(marked(blocks)).toEqual(['-two', '+three']);
  });

  it('shows a new equation beside the old, and only a new number otherwise', () => {
    const equation = (latex: string, label: string) =>
      block('paragraph', `${latex}\u2063${label}`, { textColor: 'equation' });
    const changed = mergePrintBlocks(
      [equation('y=x', '(1)')],
      [equation('y=2x', '(1)')],
    );
    expect(changed.blocks).toHaveLength(2);
    expect(changed.revisionByBlockId.size).toBe(2);
    const moved = mergePrintBlocks(
      [equation('y=x', '(1)')],
      [equation('y=x', '(2)')],
    );
    expect(moved.blocks).toHaveLength(1);
    expect(marked(moved.blocks)).toEqual(['-1', '+2']);
  });

  it('says what it cannot show', () => {
    const { notes } = mergePrintBlocks(
      [block('heading', 'Methods', { level: 2 })],
      [block('heading', 'Methods', { level: 3 })],
    );
    expect(notes).toEqual([
      'The heading “Methods” moved from level 1 to level 2.',
    ]);
  });

  it('names a changed table or equation, and quotes changed text', () => {
    const caption = block('paragraph', 'Table S2. Loss by site.', {
      textColor: 'table-caption',
    });
    const equation = (latex: string) =>
      block('paragraph', `${latex}${EQUATION_LABEL_SEPARATOR}(4)`, {
        textColor: 'equation',
      });
    const { changes } = mergePrintBlocks(
      [
        caption,
        table([['Loss'], ['14']]),
        equation('a'),
        block('paragraph', 'Old words here.'),
      ],
      [
        caption,
        table([['Loss'], ['15']]),
        equation('b'),
        block('paragraph', 'New words here.'),
      ],
    );
    expect(changes.map((change) => passageFromChange(change, 'p'))).toEqual([
      { id: 'p', text: '', place: 'Table S2' },
      { id: 'p', text: '', place: 'Equation (4)' },
      { id: 'p', text: 'New words here.' },
    ]);
  });
});
