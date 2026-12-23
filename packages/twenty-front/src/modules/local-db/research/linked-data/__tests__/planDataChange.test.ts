import 'fake-indexeddb/auto';

import { seriesFit } from '@ahzs645/graph-kit/report';
import Dexie from 'dexie';

import {
  parseDataLinks,
  type SeriesLink,
} from '@/local-db/research/linked-data/chartLinkTypes';
import { chartLinkStates } from '@/local-db/research/linked-data/chartLinkState';
import { readChartPanels } from '@/local-db/research/linked-data/chartSeries';
import { loadLinkedDataTools } from '@/local-db/research/linked-data/chartTools';
import { type LinkedDataset } from '@/local-db/research/linked-data/namedValues';
import { parseNamedValues } from '@/local-db/research/linked-data/namedValueStore';
import {
  type NamedValue,
  type NamedValueSource,
} from '@/local-db/research/linked-data/namedValueTypes';
import {
  calculateNamedValue,
  type DataChange,
  planDataChange,
} from '@/local-db/research/linked-data/planDataChange';
import {
  applyRecordChanges,
  undoRecordChanges,
} from '@/local-db/research/linked-data/recordChanges';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';
import {
  combineGraphKitFigures,
  readGraphKitSource,
  writeGraphKitSource,
} from '@/local-db/research/manuscript/manuscriptGraphKit';
import { PaperChangedError } from '@/local-db/research/replaceCombinedFigures';

import { datasetOf, FILTER_TABLE, scatterSource } from './linkedChartFixture';

const NEW_TABLE = [
  'site,loading,absorption,error,low,high',
  ...Array.from({ length: 10 }, (_, index) => {
    const loading = index + 1;
    const absorption = 3 * loading + (index % 2 === 0 ? 0.3 : -0.3);
    return `North,${loading},${absorption.toFixed(1)},0.4,${(absorption - 1).toFixed(1)},${(absorption + 1).toFixed(1)}`;
  }),
].join('\n');

const link = (fields: Partial<SeriesLink> = {}): SeriesLink => ({
  panel: 0,
  series: 0,
  seriesName: 'North',
  datasetId: 'dataset-1',
  x: 'loading',
  y: 'absorption',
  yError: { kind: 'EVEN', column: 'error' },
  filters: [{ column: 'site', operator: 'EQUALS', value: 'North' }],
  input: '',
  drawn: '',
  ...fields,
});

const define = (
  name: string,
  source: NamedValueSource,
  digits = 2,
): NamedValue => ({
  name,
  source,
  format: { rounding: 'DECIMALS', digits },
});

const series = { panel: 0, series: 0, seriesName: 'North' };

describe('planDataChange', () => {
  let database: Dexie;
  let tools: Awaited<ReturnType<typeof loadLinkedDataTools>>;

  const read = async () => ({
    manuscript: await database.table('manuscript').get('paper'),
    figures: (await database.table('figure').toArray()) as FigureLike[],
    datasets: (await database.table('dataset').toArray()) as LinkedDataset[],
  });
  const plan = async (change: DataChange) =>
    planDataChange({ ...(await read()), change, tools });
  const readyPlan = async (change: DataChange) => {
    const result = await plan(change);
    if (result.status !== 'READY') throw new Error(JSON.stringify(result));
    return result.plan;
  };
  const replace = (
    dataTable = NEW_TABLE,
    mapping: Record<string, string> = {},
  ): DataChange => ({
    kind: 'REPLACE',
    datasetId: 'dataset-1',
    dataset: { dataTable, sourceFileName: 'new.csv' },
    mapping,
  });
  const chart = async () =>
    readChartPanels(
      (await database.table('figure').get('figure-1')).diagramSource,
    )?.[0]?.series[0];

  beforeEach(async () => {
    tools = await loadLinkedDataTools();
    await Dexie.delete('plan-data-change');
    database = new Dexie('plan-data-change');
    database.version(1).stores({
      manuscript: '&id',
      figure: '&id, manuscriptId',
      dataset: '&id',
    });
    await database.table('dataset').put({
      ...datasetOf(FILTER_TABLE),
      updatedAt: 'then',
    });
    await database.table('figure').bulkPut([
      { id: 'figure-1', refKey: 'loading', diagramSource: scatterSource() },
      { id: 'figure-2', refKey: 'copied', datasetId: 'dataset-1' },
    ]);
    await database.table('manuscript').put({ id: 'paper' });
    const linked = await readyPlan({
      kind: 'LINK',
      figureId: 'figure-1',
      source: scatterSource(),
      links: [link()],
    });
    await applyRecordChanges(database, linked.records);

    const { figures, datasets } = await read();
    const values = [
      define('mean_abs', {
        kind: 'DATASET',
        datasetId: 'dataset-1',
        statistic: 'MEAN',
        column: 'absorption',
      }),
      define('slope', {
        kind: 'FIT',
        figureKey: 'loading',
        quantity: 'SLOPE',
        ...series,
      }),
      define('ratio', { kind: 'FORMULA', expression: 'mean_abs / slope' }),
      define('typed', { kind: 'TYPED', text: '4' }),
    ].map((value) => {
      const result = calculateNamedValue(value, { figures, datasets, tools });
      if ('problem' in result) throw new Error(result.problem);
      return result.value;
    });
    await database
      .table('manuscript')
      .update('paper', { namedValues: JSON.stringify(values) });
  });

  afterEach(() => database.close());

  it('draws a linked series from its columns, filters and errors', async () => {
    const drawn = await chart();
    expect(drawn?.points).toHaveLength(8);
    expect(drawn?.points[0]).toEqual([1, 3.2]);
    expect(drawn?.yErrors?.[0]).toBe(0.3);
    const { figures, datasets } = await read();
    expect(chartLinkStates(figures[0], datasets)[0]).toMatchObject({
      isOutdated: false,
      isEdited: false,
    });
  });

  it('shows each chart and each number old to new, and writes nothing', async () => {
    const before = await read();
    const result = await readyPlan(replace());
    expect(await read()).toEqual(before);

    expect(result.figures).toHaveLength(1);
    expect(result.figures[0]).toMatchObject({
      key: 'loading',
      series: [{ label: 'North', pointsBefore: 8, pointsAfter: 10 }],
      overwritten: [],
    });
    expect(result.unlinkedFigureKeys).toEqual(['copied']);
    const printed = Object.fromEntries(
      result.values.map(({ name, before: old, after }) => [
        name,
        [old, after].map((state) =>
          state !== undefined && state.status !== 'MISSING'
            ? state.text
            : state?.status,
        ),
      ]),
    );
    // 2x + 1 over 1…12 has the mean 14, 3x over 1…10 the mean 16.5.
    expect(printed.mean_abs).toEqual(['14.00', '16.50']);
    const points = Array.from({ length: 10 }, (_, index): [number, number] => [
      index + 1,
      Number((3 * (index + 1) + (index % 2 === 0 ? 0.3 : -0.3)).toFixed(1)),
    ]);
    const { slope } = seriesFit({ points, fit: { method: 'ols' } });
    expect(printed.slope[1]).toBe(slope.toFixed(2));
    expect(printed.ratio[1]).toBe((16.5 / slope).toFixed(2));
    expect(printed).not.toHaveProperty('typed');
  });

  it('writes everything at once and takes it back again', async () => {
    const before = await read();
    const changed = await applyRecordChanges(
      database,
      (await readyPlan(replace())).records,
    );
    expect((await chart())?.points).toHaveLength(10);
    const after = await read();
    expect(after.datasets[0].sourceFileName).toBe('new.csv');
    // Nothing is left out of date, and doing it again changes nothing.
    const again = await readyPlan({ kind: 'UPDATE' });
    expect(again.values).toEqual([]);
    expect(again.records).toEqual([]);

    await undoRecordChanges(database, changed);
    const undone = await read();
    expect(undone.figures[0].diagramSource).toBe(
      before.figures[0].diagramSource,
    );
    expect(undone.manuscript.namedValues).toBe(before.manuscript.namedValues);
    expect(undone.datasets[0].dataTable).toBe(FILTER_TABLE);
  });

  it('writes nothing when one record changed since the preview', async () => {
    const { records } = await readyPlan(replace());
    await database
      .table('manuscript')
      .update('paper', { namedValues: '[]', updatedAt: 'later' });
    const before = await read();
    await expect(applyRecordChanges(database, records)).rejects.toThrow(
      PaperChangedError,
    );
    expect(await read()).toEqual(before);
  });

  it('does not undo over a later edit', async () => {
    const changed = await applyRecordChanges(
      database,
      (await readyPlan(replace())).records,
    );
    await database.table('figure').update('figure-1', {
      caption: 'Written since',
      updatedAt: 'later',
    });
    const before = await read();
    await expect(undoRecordChanges(database, changed)).rejects.toThrow(
      PaperChangedError,
    );
    expect(await read()).toEqual(before);
  });

  it('asks for a renamed column instead of guessing it', async () => {
    const renamed = NEW_TABLE.replace('absorption', 'absorption_Mm');
    const result = await plan(replace(renamed));
    expect(result).toMatchObject({
      status: 'NEEDS_COLUMNS',
      missing: [
        {
          column: 'absorption',
          usedBy: ['chart #loading', 'number mean_abs'],
        },
      ],
    });
    // A column that is not there either is no answer.
    expect(
      (await plan(replace(renamed, { absorption: 'absorbtion' }))).status,
    ).toBe('NEEDS_COLUMNS');
    const { records } = await readyPlan(
      replace(renamed, { absorption: 'absorption_Mm' }),
    );
    await applyRecordChanges(database, records);
    const { figures, manuscript } = await read();
    expect(parseDataLinks(figures[0].dataLinks)[0].y).toBe('absorption_Mm');
    expect(parseNamedValues(manuscript.namedValues)[0].source).toMatchObject({
      column: 'absorption_Mm',
    });
  });

  it('refuses data a chart cannot be drawn from, naming row and column', async () => {
    const result = await plan(replace(NEW_TABLE.replace('5.7', 'below')));
    expect(result).toMatchObject({
      status: 'REFUSED',
      problems: [expect.stringContaining('“absorption” holds “below”')],
    });
  });

  it('says that edits by hand will be replaced', async () => {
    const figure = await database.table('figure').get('figure-1');
    await database.table('figure').update('figure-1', {
      diagramSource: figure.diagramSource.replace('[1,3.2]', '[1,9]'),
    });
    expect((await readyPlan(replace())).figures[0].overwritten).toEqual([
      'North',
    ]);
    // The same readings again leave the edit alone.
    const same = await readyPlan(replace(FILTER_TABLE));
    expect(same.figures[0].notes).toEqual([
      expect.stringContaining('the edits stay'),
    ]);
    expect(same.figures[0].sourceAfter).toBe(same.figures[0].sourceBefore);
  });

  it('shows a number that can no longer be worked out', async () => {
    const { manuscript } = await read();
    const values = parseNamedValues(manuscript.namedValues);
    await database.table('manuscript').update('paper', {
      namedValues: JSON.stringify([
        ...values,
        {
          name: 'south',
          source: {
            kind: 'DATASET',
            datasetId: 'dataset-1',
            statistic: 'MEAN',
            column: 'absorption',
            filters: [{ column: 'site', operator: 'EQUALS', value: 'South' }],
          },
          format: { rounding: 'DECIMALS', digits: 1 },
          result: 22,
        },
      ]),
    });
    const { values: changes } = await readyPlan(replace());
    expect(changes.find(({ name }) => name === 'south')?.after.status).toBe(
      'MISSING',
    );
  });

  it('links each panel of a combined figure to its own columns', async () => {
    const single = readGraphKitSource(scatterSource());
    const source = writeGraphKitSource(
      combineGraphKitFigures([single, single], 2, {}),
    );
    const { figures } = await readyPlan({
      kind: 'LINK',
      figureId: 'figure-1',
      source,
      links: [
        link(),
        link({
          panel: 1,
          filters: [{ column: 'site', operator: 'EQUALS', value: 'South' }],
        }),
      ],
    });
    const panels = readChartPanels(figures[0].sourceAfter);
    expect(panels?.map((panel) => panel?.series[0].points.length)).toEqual([
      8, 4,
    ]);
  });

  it('links a series of a chart with stacked panels and leaves the rest as it was', async () => {
    const kept = [
      { x: 0, y: 0.1, range: [0.05, 0.3], note: 'first' },
      { x: 1, y: null },
    ];
    const source = JSON.stringify({
      version: 1,
      kind: 'panels',
      options: { title: 'Made up' },
      xLabel: 'Loading',
      panels: [
        {
          label: 'Top',
          unit: '',
          series: [{ name: 'Kept', band: 'range', points: kept }],
        },
        {
          label: 'Bottom',
          unit: '',
          series: [
            { name: 'North', marksOnly: true, points: [{ x: 1, y: 1 }] },
          ],
        },
      ],
    });
    const { figures } = await readyPlan({
      kind: 'LINK',
      figureId: 'figure-1',
      source,
      links: [
        link({
          series: 1,
          yError: { kind: 'ENDS', low: 'low', high: 'high' },
        }),
      ],
    });
    const drawn = JSON.parse(figures[0].sourceAfter);
    expect(drawn.panels[0].series[0].points).toEqual(kept);
    const [north] = drawn.panels[1].series;
    expect(north.marksOnly).toBe(true);
    expect(north.points).toHaveLength(8);
    // The first row of the table, with the ends of its interval as they stand.
    expect(north.points[0]).toEqual({ x: 1, y: 3.2, range: [2.7, 3.6] });
    expect(north.points.map(({ x }: { x: number }) => x)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
  });

  it('refuses data that lie outside the limits of a chart', async () => {
    const source = JSON.stringify({
      version: 1,
      kind: 'panels',
      options: { title: 'Made up' },
      xLabel: 'Loading',
      panels: [
        {
          label: 'Top',
          unit: '',
          domain: [0, 5],
          series: [{ name: 'North', points: [{ x: 1, y: 1 }] }],
        },
      ],
    });
    const result = await plan({
      kind: 'LINK',
      figureId: 'figure-1',
      source,
      links: [link({ yError: undefined })],
    });
    expect(result).toEqual({
      status: 'REFUSED',
      problems: [expect.stringContaining('outside the axis limits')],
    });
  });
});
