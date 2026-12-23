import { chartExamples } from '@ahzs645/graph-kit/examples';
import { type XYChart } from '@ahzs645/graph-kit/report';

import { checkManuscriptFigures } from '@/local-db/research/manuscript/manuscriptFigureCheck';
import { chartPngWidth } from '@/local-db/research/manuscript/manuscriptChartFiles';
import {
  figureDotsPerInch,
  journalFigureRules,
} from '@/local-db/research/manuscript/manuscriptFigureStyle';
import { type NumberedFigure } from '@/local-db/research/manuscript/manuscriptTypes';

const chart = (
  publication: XYChart['publication'],
  options: Partial<XYChart['options']> = {},
): string =>
  JSON.stringify({
    kind: 'xy',
    version: 1,
    series: [
      {
        name: 'Pairs',
        points: [
          [1, 1.2],
          [2, 1.9],
          [4, 4.3],
        ],
      },
    ],
    options: {
      view: 'scatter',
      legend: 'none',
      width: 900,
      height: 480,
      xLabel: 'Depth (m)',
      yLabel: 'Carbon (µg)',
      ...options,
    },
    publication: { preset: 'journal', ...publication },
  });
const figure = (diagramSource: string, more = {}): NumberedFigure => ({
  id: 'one',
  label: 'Figure 1',
  number: '1',
  crossRefLabel: 'Fig. 1',
  diagramSource,
  ...more,
});
const elsevier = { citationStyleId: 'elsevier-harvard' };

describe('checkManuscriptFigures', () => {
  it('should hold a chart to the rules of its journal', async () => {
    const source = chart({ widthMm: 100, fontSizePt: 6.5 });
    const checks = await checkManuscriptFigures([figure(source)], elsevier);
    expect(checks.map(({ severity }) => severity)).toEqual([
      'WARNING',
      'WARNING',
    ]);
    expect(checks[0]).toMatchObject({ label: 'Figure 1', target: 'figures' });
    expect(checks[0].detail).toContain('below 7 pt');
    expect(checks[1].detail).toContain('columns are 90 and 190 mm');
  });

  it('should say when the charts are sound, and skip papers without one', async () => {
    expect(
      await checkManuscriptFigures(
        [figure(chart({ widthMm: 90, fontSizePt: 8 }))],
        elsevier,
      ),
    ).toEqual([expect.objectContaining({ severity: 'READY' })]);
    expect(
      await checkManuscriptFigures(
        [
          figure('flowchart TD'),
          figure(chart({}), { imageUrl: 'data:image/png;base64,AA==' }),
        ],
        elsevier,
      ),
    ).toEqual([]);
  });

  it('should block a chart with example data or one that cannot be drawn', async () => {
    const [example] = await checkManuscriptFigures(
      [figure(JSON.stringify(chartExamples()[0].figure))],
      {},
    );
    expect(example).toMatchObject({ severity: 'ERROR' });
    expect(example.detail).toContain('made-up example data');
    const [broken] = await checkManuscriptFigures(
      [figure('{"kind":"xy"}')],
      {},
    );
    expect(broken).toMatchObject({ severity: 'ERROR' });
  });
});

describe('journal rules for figures', () => {
  it('should prefer the template, and never go below 600 dpi', () => {
    expect(
      journalFigureRules({ ...elsevier, figureMinimumFontPt: 9 }),
    ).toMatchObject({ minimumFontPt: 9, dotsPerInch: 1000 });
    expect(figureDotsPerInch(elsevier)).toBe(1000);
    expect(
      figureDotsPerInch({ citationStyleId: 'copernicus-publications' }),
    ).toBe(600);
  });

  it('should keep a large picture within what a browser can draw', () => {
    expect(chartPngWidth(3, 2, 600)).toBe(1800);
    expect(chartPngWidth(7.48, 5, 1200)).toBeLessThanOrEqual(8192);
    const width = chartPngWidth(7.48, 9, 1000);
    expect((width * width * 9) / 7.48).toBeLessThanOrEqual(32_000_000);
    // Still far above the 300 dpi that journals ask for.
    expect(width / 7.48).toBeGreaterThan(600);
  });
});
