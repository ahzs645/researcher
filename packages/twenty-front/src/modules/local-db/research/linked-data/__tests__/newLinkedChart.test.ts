import { chartLinkStates } from '@/local-db/research/linked-data/chartLinkState';
import { readChartPanels } from '@/local-db/research/linked-data/chartSeries';
import { loadLinkedDataTools } from '@/local-db/research/linked-data/chartTools';
import { newLinkedChart } from '@/local-db/research/linked-data/newLinkedChart';

import { datasetOf, FILTER_TABLE } from './linkedChartFixture';

const choice = {
  view: 'scatter' as const,
  x: 'loading',
  y: 'absorption',
  yError: 'error',
  groupBy: 'site',
  hasFit: true,
};

describe('newLinkedChart', () => {
  it('draws a series for each group, linked and up to date', async () => {
    const tools = await loadLinkedDataTools();
    const dataset = datasetOf(FILTER_TABLE);
    const result = newLinkedChart(dataset, choice, tools);
    if ('problem' in result) throw new Error(result.problem);
    const panels = readChartPanels(result.chart.diagramSource);
    expect(
      panels?.[0]?.series.map(({ name, points, yErrors }) => [
        name,
        points.length,
        yErrors?.length,
      ]),
    ).toEqual([
      ['North', 8, 8],
      ['South', 4, 4],
    ]);
    expect(
      chartLinkStates(result.chart, [dataset]).map(
        ({ isOutdated, isEdited, problem }) => [isOutdated, isEdited, problem],
      ),
    ).toEqual([
      [false, false, undefined],
      [false, false, undefined],
    ]);
  });

  it('gives dates a time axis and names bars after their rows', async () => {
    const tools = await loadLinkedDataTools();
    const dataset = datasetOf('day,v\n2024-01-01,1\n2024-01-02,3');
    const draw = (view: 'line' | 'bar') => {
      const result = newLinkedChart(
        dataset,
        { ...choice, view, x: 'day', y: 'v', yError: '', groupBy: '' },
        tools,
      );
      if ('problem' in result) throw new Error(result.problem);
      return readChartPanels(result.chart.diagramSource)?.[0]?.options;
    };
    expect(draw('line')?.xScale).toBe('time');
    expect(draw('bar')?.categories).toEqual(['2024-01-01', '2024-01-02']);
  });

  it('says what is wrong instead of drawing something else', async () => {
    const tools = await loadLinkedDataTools();
    const dataset = datasetOf(FILTER_TABLE);
    expect(newLinkedChart(dataset, { ...choice, y: '' }, tools)).toEqual({
      problem: 'Choose the columns for X and Y.',
    });
    expect(
      newLinkedChart(dataset, { ...choice, y: 'site', yError: '' }, tools),
    ).toEqual({ problem: expect.stringContaining('not a number') });
  });
});
