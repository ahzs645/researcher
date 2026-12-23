import { type ChartStyle, safePalettes } from '@ahzs645/graph-kit/chart-style';
import { type XYChart } from '@ahzs645/graph-kit/report';

import { restyleChart } from '@/local-db/research/manuscript/manuscriptChartRestyle';

const [OWN, STYLED, NAMED] = safePalettes[0].colors;

const chart: XYChart = {
  kind: 'xy',
  version: 1,
  series: [
    {
      name: 'Site A',
      color: OWN,
      points: [
        [1, 1.2],
        [2, 1.9],
        [4, 4.3],
      ],
    },
  ],
  options: {
    view: 'line',
    legend: 'none',
    xLabel: 'Day',
    width: 900,
    height: 480,
  },
};
const source = JSON.stringify(chart);
const style: ChartStyle = {
  kind: 'graph-kit-style',
  version: 1,
  name: 'Mine',
  publication: { preset: 'journal', widthMm: 90, fontSizePt: 8 },
  names: [{ name: 'Site A', color: STYLED }],
};
const options = { names: [], usesColors: true, figureStyle: null };

const restyled = (
  chosen: ChartStyle | null,
  changes: Partial<Parameters<typeof restyleChart>[2]> = {},
) => {
  const result = restyleChart(source, chosen, { ...options, ...changes });
  if (result.source === null) throw new Error(result.reason);
  return { ...result, figure: JSON.parse(result.source) as XYChart };
};

describe('restyleChart', () => {
  it('changes the look and nothing else', () => {
    const { figure, svg } = restyled(style);
    expect(figure.publication).toMatchObject({ widthMm: 90, fontSizePt: 8 });
    expect(figure.series[0]).toEqual({ ...chart.series[0], color: STYLED });
    expect(figure.options).toMatchObject({ view: 'line', xLabel: 'Day' });
    expect(svg).toContain('data-width-mm="90"');
  });

  it('keeps the colours of the chart when asked to', () => {
    expect(restyled(style, { usesColors: false }).figure.series[0].color).toBe(
      OWN,
    );
  });

  it("uses the workspace's colours by name where the style has none", () => {
    const names = [{ name: 'Site A', color: NAMED }];
    expect(restyled(style, { names }).figure.series[0].color).toBe(STYLED);
    expect(
      restyled({ ...style, names: undefined }, { names }).figure.series[0]
        .color,
    ).toBe(NAMED);
  });

  it("leaves out what the paper's shared style already says", () => {
    const { figure } = restyled(style, { figureStyle: { widthMm: 90 } });
    expect(figure.publication).not.toHaveProperty('widthMm');
    expect(figure.publication).toMatchObject({ fontSizePt: 8 });
  });

  it('leaves a chart as it is without a style', () => {
    expect(restyled(null).source).toBe(source);
  });

  it('says why a chart cannot be styled', () => {
    expect(restyleChart('{"kind":"xy"}', style, options)).toEqual({
      source: null,
      reason: expect.not.stringContaining('GraphKit:'),
    });
  });
});
