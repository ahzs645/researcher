import { type XYChart } from '@ahzs645/graph-kit/report';

import {
  combinedCaption,
  type CombinedPart,
  rewriteCombinedReferences,
} from '@/local-db/research/manuscript/manuscriptFigureCombine';
import {
  combineGraphKitFigures,
  drawGraphKitFigure,
  graphKitPanelCount,
} from '@/local-db/research/manuscript/manuscriptGraphKit';

const part = (
  refKey: string,
  caption: string,
  panelCount = 1,
): CombinedPart => ({
  figure: { id: `id-${refKey}`, refKey, caption },
  panelCount,
});

const chart: XYChart = {
  kind: 'xy',
  version: 1,
  series: [
    {
      name: 'Pairs',
      points: [
        [1, 1.2],
        [2, 1.9],
      ],
    },
  ],
  options: { view: 'scatter', legend: 'none', width: 900, height: 480 },
  publication: { preset: 'journal', widthMm: 83, aspect: { mode: 'equal' } },
};
const copernicus = { citationStyleId: 'copernicus-publications' };

describe('combinedCaption', () => {
  it('should name each panel, and move the letters of a grid', () => {
    expect(
      combinedCaption([part('one', 'Response.'), part('two', 'Residuals.')]),
    ).toBe('(a) Response. (b) Residuals.');
    expect(
      combinedCaption([
        part('grid', '(a) First. (b) Second.', 2),
        part('next', 'Third.'),
      ]),
    ).toBe('(a) First. (b) Second. (c) Third.');
    expect(
      combinedCaption([
        part('next', 'Third.'),
        part('grid', '(a) First. (b) Second (n).', 2),
      ]),
    ).toBe('(a) Third. (b) First. (c) Second (n).');
  });
});

describe('rewriteCombinedReferences', () => {
  it('should point the text at the panels and place the figure once', () => {
    const parts = [part('one', ''), part('two', '')];
    const first = rewriteCombinedReferences({
      text: 'See [#one] and [#fig:Two].\n\n[[asset:two]]\n\nAs in [#other].',
      parts,
      combinedKey: 'both',
    });
    expect(first).toEqual({
      text: 'See [#both]a and [#both]b.\n\n[[asset:both]]\n\nAs in [#other].',
      isPlaced: true,
    });
    expect(
      rewriteCombinedReferences({
        text: 'Text.\n\n[[asset:one]]\n\nMore.',
        parts,
        combinedKey: 'both',
        isPlaced: first.isPlaced,
      }).text,
    ).toBe('Text.\n\nMore.');
  });

  it('should move the letters of a grid that is no longer first', () => {
    expect(
      rewriteCombinedReferences({
        text: '[#grid]b, [#grid] and [#grid]are',
        parts: [part('one', ''), part('grid', '', 2)],
        combinedKey: 'all',
      }).text,
    ).toBe('[#all]c, [#all] and [#all]are');
  });
});

describe('combineGraphKitFigures', () => {
  it('should make one figure of the journal width with labelled panels', () => {
    const combined = combineGraphKitFigures([chart, chart], 2, copernicus);
    expect(graphKitPanelCount(combined)).toBe(2);
    expect(combined.publication).toMatchObject({
      preset: 'journal',
      widthMm: 120,
      panelLabel: '(a)',
    });
    const svg = drawGraphKitFigure(combined, null);
    expect(svg).toContain('data-width-mm="120"');
    expect(svg).toContain('>(b)<');
  });

  it('should add its panels when one of them is a grid', () => {
    const grid = combineGraphKitFigures([chart, chart], 2, {});
    const combined = combineGraphKitFigures([grid, chart], 1, copernicus);
    expect(graphKitPanelCount(combined)).toBe(3);
    expect(combined.publication?.widthMm).toBe(83);
  });
});
