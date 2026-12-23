import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import { buildBlockNoteDocument } from '@/local-db/research/manuscript/manuscriptBlocks';
import { COPERNICUS_PACKAGE } from '@/local-db/research/submission/copernicusPackage';
import { withFiguresAtEnd } from '@/local-db/research/submission/createJournalPackage';
import { buildSubmissionBundles } from '@/local-db/research/submission/submissionBundles';

import { paperInput } from './submissionFixture';

jest.mock('@blocknote/core', () =>
  jest
    .requireActual('@/local-db/research/testing/blockNoteMocks')
    .blockNoteCoreMock(),
);

const split = (style = {}) =>
  buildSubmissionBundles(
    { ...paperInput(), style: { ...paperInput().style, ...style } },
    COPERNICUS_PACKAGE,
  );

const textOf = (bundle: ManuscriptBundle | null): string =>
  bundle === null
    ? ''
    : buildBlockNoteDocument(bundle)
        .blocks.map((block) =>
          block.type === 'image'
            ? block.props.caption
            : Array.isArray(block.content)
              ? block.content
                  .map((inline) => ('text' in inline ? inline.text : ''))
                  .join('')
              : `<${block.type}>`,
        )
        .join('\n');

describe('splitting the supplement', () => {
  it('keeps the numbers of the whole paper in both files', async () => {
    const { main, supplement } = await split();
    const mainText = textOf(main);
    const supplementText = textOf(supplement);
    expect(mainText).toContain('See Fig. 1, Fig. S1 and Sect. S1.');
    expect(mainText).not.toContain('Further checks');
    expect(mainText).not.toContain('Caption of fig-extra');
    expect(supplementText).toContain('Beside Fig. 1 of Sect. 2.');
    expect(supplementText).toContain('Figure S1. Caption of fig-extra.');
    expect(supplementText).toContain('S1 Further checks');
  });

  it('leaves the title and the authors out of the supplement', async () => {
    const { main, supplement } = await split();
    expect(textOf(main)).toContain('A made-up paper');
    expect(textOf(supplement)).not.toMatch(
      /A made-up paper|Birch \*|Institute|ada@/,
    );
    expect(textOf(supplement).startsWith('S1 Further checks')).toBe(true);
    expect(supplement?.style.lineNumbering).toBe(false);
    expect(supplement?.style.pageNumbering).toBe(true);
  });

  it('gives each file the references it cites', async () => {
    const { main, supplement } = await split();
    expect(main.printedReferenceKeys).toEqual(
      expect.arrayContaining(['alpha2020', 'data2021']),
    );
    expect(main.printedReferenceKeys).toHaveLength(2);
    expect(supplement?.printedReferenceKeys).toEqual(
      expect.arrayContaining(['alpha2020', 'beta2019']),
    );
    expect(supplement?.bibliography).toHaveLength(2);
  });

  it('keeps one list where references are numbered', async () => {
    const { main, supplement } = await split({
      citationMode: 'NUMERIC',
      citationStyleId: null,
    });
    expect(main.bibliography).toHaveLength(3);
    expect(supplement?.bibliography).toEqual([]);
  });

  it('is one file for a paper without a supplement', async () => {
    const input = paperInput();
    const { main, supplement } = await buildSubmissionBundles(
      {
        ...input,
        sections: input.sections.filter(
          ({ placement }) => placement !== 'SUPPLEMENT',
        ),
        figures: input.figures.filter(
          ({ placement }) => placement !== 'SUPPLEMENT',
        ),
      },
      COPERNICUS_PACKAGE,
    );
    expect(supplement).toBeNull();
    expect(main.nodes.length).toBeGreaterThan(0);
  });

  it('puts tables and then captions after the text for typesetting', async () => {
    const { main } = await split();
    const { nodes } = withFiguresAtEnd(main);
    expect(nodes.slice(-4).map(({ kind }) => kind)).toEqual([
      'bibliography',
      'table',
      'figure',
      'figure',
    ]);
    const text = textOf(withFiguresAtEnd(main));
    expect(text).toMatch(
      /Table 1\. Caption of tab-one\.\n<table>\nFigure 1\. Caption of fig-one\.\nFigure 2\. Caption of fig-two\.\s*$/,
    );
  });
});
