import { pdfLineBaselines } from '@/local-db/research/manuscript/manuscriptPdfLineNumbers';

jest.mock('@react-pdf/renderer', () => ({ Text: 'Text', View: 'View' }));

const text = (top: number, lines: [number, string][], props = {}) => ({
  type: 'TEXT',
  box: { top },
  props,
  lines: lines.map(([y, string]) => ({ string, ascent: 9, box: { y } })),
});

describe('pdfLineBaselines', () => {
  it('finds each line of text on each page', () => {
    expect(
      pdfLineBaselines({
        children: [
          {
            children: [
              {
                type: 'VIEW',
                box: { top: 72 },
                children: [
                  text(3, [
                    [0, 'First'],
                    [20, 'Second'],
                  ]),
                ],
              },
            ],
          },
          // Continued from the page before, still measured from there.
          { children: [text(72, [[40, 'Third']])] },
        ],
      }),
    ).toEqual([[84, 104], [81]]);
  });

  it('does not count blank lines, tables, fixed text or a bullet twice', () => {
    expect(
      pdfLineBaselines({
        children: [
          {
            children: [
              text(0, [[0, '\u00a0']]),
              text(100, [[0, '•']]),
              text(100, [[0, 'Item']]),
              {
                type: 'VIEW',
                box: { top: 200 },
                props: { lineNumbers: 'skip' },
                children: [text(0, [[0, 'Cell']])],
              },
              text(800, [[0, '1']], { fixed: true }),
            ],
          },
        ],
      }),
    ).toEqual([[109]]);
  });
});
