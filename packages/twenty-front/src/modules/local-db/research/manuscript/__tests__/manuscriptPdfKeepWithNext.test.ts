import { Fragment, type ReactElement } from 'react';

import { pointsToKeepAhead } from '@/local-db/research/manuscript/manuscriptPdfKeepWithNext';
import { createManuscriptPdfTableMapping } from '@/local-db/research/manuscript/manuscriptPdfTable';

jest.mock('@react-pdf/renderer', () => ({ Text: 'Text', View: 'View' }));

describe('pointsToKeepAhead', () => {
  it('keeps headings with their text and captions with their table', () => {
    expect([
      ...pointsToKeepAhead(
        [
          { id: 'section', type: 'heading' },
          { id: 'subsection', type: 'heading' },
          { id: 'text', type: 'paragraph' },
          {
            id: 'caption',
            type: 'paragraph',
            props: { textColor: 'table-caption' },
          },
          { id: 'table', type: 'table' },
          { id: 'last', type: 'heading' },
        ],
        {
          heading: 20,
          twoLines: 50,
          firstTableGroups: new Map([['table', 300]]),
        },
      ),
    ]).toEqual([
      ['caption', 300],
      ['subsection', 50],
      ['section', 70],
    ]);
  });
});

describe('createManuscriptPdfTableMapping', () => {
  it('puts no box around the parts of a table that spans pages', () => {
    const heights: number[] = [];
    const table = createManuscriptPdfTableMapping({
      tableStyle: 'ACADEMIC',
      fontFamily: ['Tinos'],
      tableFontSize: 10,
      tableLineSpacing: 1,
      onFirstGroupHeight: (_, height) => heights.push(height),
      columnWidths: () => [450],
      renderText: (text) => [text],
    })({
      id: 'table',
      content: {
        headerRows: 1,
        rows: Array.from({ length: 60 }, (_, row) => ({
          cells: [{ type: 'tableCell', content: `Row ${row}` }],
        })),
      },
    }) as ReactElement<{ children: ReactElement<{ wrap: boolean }>[] }>;

    // A box here made react-pdf squeeze the rows over one another.
    expect(table.type).toBe(Fragment);
    expect(table.props.children.length).toBeGreaterThan(1);
    expect(table.props.children.map(({ props }) => props.wrap)).toEqual(
      table.props.children.map(() => false),
    );
    expect(heights).toHaveLength(1);
  });
});
