import { crossPlot, type XYChart } from '@ahzs645/graph-kit/report';

import {
  buildManuscriptBundle,
  type BuildBundleInput,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  diagramImageFields,
  diagramRasterWidth,
  RASTERIZED_DIAGRAM_WIDTH,
  renderManuscriptDiagrams,
  standaloneSvgDocument,
} from '@/local-db/research/manuscript/manuscriptDiagram';
import {
  parseManuscriptExportStyleOverrides,
  serializeManuscriptExportStyleOverrides,
} from '@/local-db/research/manuscript/manuscriptExportStyleOverrides';
import {
  journalFigureWidths,
  parseFigureStyle,
  pickFigureStyle,
  printedWidthMm,
} from '@/local-db/research/manuscript/manuscriptFigureStyle';
import {
  drawGraphKitFigure,
  readGraphKitSource,
  withFigureStyle,
  withoutFigureStyle,
} from '@/local-db/research/manuscript/manuscriptGraphKit';
import {
  describeImageSource,
  figureToMarkdown,
} from '@/local-db/research/manuscript/manuscriptImages';

const pairs: XYChart = {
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
  options: { view: 'scatter', legend: 'none', width: 900, height: 480 },
};

describe('journalFigureWidths', () => {
  it('knows the widths of the publisher behind a template', () => {
    expect(
      journalFigureWidths({ citationStyleId: 'copernicus-publications' }),
    ).toEqual({ oneColumnMm: 83, twoColumnsMm: 120 });
    expect(
      journalFigureWidths({ citationStyleId: 'atmospheric-environment' }),
    ).toEqual({ oneColumnMm: 90, twoColumnsMm: 190 });
  });

  it('prefers the widths the template states', () => {
    expect(
      journalFigureWidths({
        citationStyleId: 'nature',
        figureWidthOneColumnMm: 88,
        figureWidthTwoColumnsMm: null,
      }),
    ).toEqual({ oneColumnMm: 88, twoColumnsMm: 183 });
  });

  it('offers nothing for a journal it does not know', () => {
    expect(journalFigureWidths({ citationStyleId: 'apa' })).toBeNull();
    expect(journalFigureWidths({})).toBeNull();
  });
});

describe('the shared figure style', () => {
  it('leaves out what belongs to one figure', () => {
    expect(
      pickFigureStyle({
        ...crossPlot({ preset: 'journal', widthMm: 83 }),
        panelLabel: '(a)',
        heightMm: 60,
      }),
    ).toEqual({ preset: 'journal', widthMm: 83 });
    expect(pickFigureStyle(crossPlot())).toBeNull();
  });

  it('is stored with the export overrides', () => {
    const figureStyle = JSON.stringify({ preset: 'journal', fontSizePt: 7 });
    const stored = serializeManuscriptExportStyleOverrides({ figureStyle });
    expect(
      parseFigureStyle(parseManuscriptExportStyleOverrides(stored).figureStyle),
    ).toEqual({ preset: 'journal', fontSizePt: 7 });
    expect(parseFigureStyle('not json')).toBeNull();
    expect(parseFigureStyle('')).toBeNull();
  });

  it('sits under the settings of each figure', () => {
    const shared = { preset: 'journal', widthMm: 83, fontSizePt: 7 } as const;
    expect(withFigureStyle(pairs, shared).publication).toEqual(shared);
    expect(
      withFigureStyle(
        { ...pairs, publication: { widthMm: 120, aspect: { mode: 'equal' } } },
        shared,
      ).publication,
    ).toEqual({ ...shared, widthMm: 120, aspect: { mode: 'equal' } });
  });

  it('saves only what a figure changes, and draws the same afterwards', () => {
    const shared = {
      preset: 'journal',
      widthMm: 83,
      grid: 'major',
      fontSizePt: 7,
    } as const;
    const opened = withFigureStyle(pairs, shared);
    // One setting changed, one put back to GraphKit's own default.
    const { grid: _grid, ...publication } = opened.publication ?? {};
    const edited = {
      ...opened,
      publication: { ...publication, widthMm: 120 },
    } as XYChart;
    const saved = withoutFigureStyle(edited, shared);
    expect(saved.publication).toEqual({ widthMm: 120, grid: 'none' });
    expect(drawGraphKitFigure(saved, shared)).toBe(
      drawGraphKitFigure(edited, null),
    );
  });

  it('leaves no settings on a figure that follows it entirely', () => {
    const shared = { preset: 'journal', widthMm: 83 } as const;
    expect(
      withoutFigureStyle(withFigureStyle(pairs, shared), shared),
    ).not.toHaveProperty('publication');
  });

  it('never costs the paper a figure', () => {
    const impossible = { widthMm: 5000 };
    expect(drawGraphKitFigure(pairs, impossible)).toMatch(/^<svg/);
  });
});

describe('exporting a printed figure', () => {
  const source = JSON.stringify({
    ...pairs,
    publication: crossPlot({ preset: 'journal', widthMm: 83 }),
  });
  const input = (figureStyle?: string): BuildBundleInput => ({
    manuscript: { id: 'm', name: 'Paper' },
    style: { figureLabelFormat: 'Figure {n}', figureStyle },
    sections: [],
    figures: [
      {
        id: 'f1',
        refKey: 'pairs',
        caption: 'Two methods.',
        assetKind: 'FIGURE',
        placement: 'MAIN',
        diagramSource: source,
      },
    ],
    references: [],
  });

  it('draws every chart in the shared style', async () => {
    const bundle = buildManuscriptBundle(
      input(JSON.stringify({ fontSizePt: 7 })),
    );
    const [svg] = [...(await renderManuscriptDiagrams(bundle)).values()];
    expect(svg).toContain('font-size="7"');
    expect(printedWidthMm(svg)).toBe(83);
  });

  it('places the picture at its printed width, at 600 dots per inch', () => {
    const svg = drawGraphKitFigure(readGraphKitSource(source), null);
    expect(diagramRasterWidth(svg)).toBe(1961);
    const fields = diagramImageFields(svg, 'data:image/png;base64,', source);
    // 83 mm of the 600 px (158.75 mm) text column.
    expect(fields.widthPercent).toBeCloseTo((83 / 158.75) * 100, 6);
    expect(fields.imageSvg).toBe(svg);
  });

  it('hands the rasterizer well-formed XML', () => {
    const svg = standaloneSvgDocument(
      drawGraphKitFigure(readGraphKitSource(source), null),
    );
    const root = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(root.querySelector('parsererror')).toBeNull();
    expect(root.documentElement.getAttribute('data-width-mm')).toBe('83');
  });

  it('leaves the width of other artwork alone', () => {
    const svg = '<svg viewBox="0 0 10 10"></svg>';
    expect(diagramRasterWidth(svg)).toBe(RASTERIZED_DIAGRAM_WIDTH);
    expect(diagramImageFields(svg, 'data:,', 'flowchart TD')).toEqual({
      imageUrl: 'data:,',
      imageSource: 'DIAGRAM',
    });
  });

  it('opens the chart file GraphKit saves', () => {
    expect(
      readGraphKitSource(
        JSON.stringify({ renderer: 'graph-kit', source: pairs }),
      ),
    ).toMatchObject({ kind: 'xy' });
  });

  it('names a chart as one, not as a Mermaid diagram', () => {
    const [figure] = buildManuscriptBundle(input()).numberedFigures;
    expect(describeImageSource(figure)).toContain('GraphKit chart');
    expect(figureToMarkdown(figure)).toContain('```json\n{"kind":"xy"');
  });
});
