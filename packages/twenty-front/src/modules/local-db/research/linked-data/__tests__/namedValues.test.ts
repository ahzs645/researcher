import {
  readChartPanels,
  seriesInputFingerprint,
} from '@/local-db/research/linked-data/chartSeries';
import { loadLinkedDataTools } from '@/local-db/research/linked-data/chartTools';
import {
  parseNamedValues,
  serializeNamedValues,
} from '@/local-db/research/linked-data/namedValueStore';
import {
  describeValueOrigin,
  evaluateNamedValues,
} from '@/local-db/research/linked-data/namedValues';
import {
  type NamedValue,
  type NamedValueSource,
} from '@/local-db/research/linked-data/namedValueTypes';
import { PLAIN_FORMAT } from '@/local-db/research/linked-data/valueFormat';
import { seriesFit } from '@ahzs645/graph-kit/report';

import { datasetOf, FILTER_TABLE, scatterSource } from './linkedChartFixture';

const value = (
  name: string,
  source: NamedValueSource,
  fields: Partial<NamedValue> = {},
): NamedValue => ({ name, source, format: PLAIN_FORMAT, ...fields });

const formula = (name: string, expression: string) =>
  value(name, { kind: 'FORMULA', expression });
const typed = (name: string, text: string) =>
  value(name, { kind: 'TYPED', text });
const mean = (fields: Partial<NamedValue> = {}) =>
  value(
    'mean_abs',
    {
      kind: 'DATASET',
      datasetId: 'dataset-1',
      statistic: 'MEAN',
      column: 'absorption',
    },
    { format: { rounding: 'DECIMALS', digits: 1 }, ...fields },
  );

const evaluate = (
  values: NamedValue[],
  rest: Partial<Parameters<typeof evaluateNamedValues>[0]> = {},
) => evaluateNamedValues({ values, figures: [], datasets: [], ...rest });

describe('evaluateNamedValues', () => {
  it('works formulas out from other numbers, in any order', () => {
    const states = evaluate([
      formula('change', '100 * (now - before) / before'),
      typed('now', '2.2'),
      typed('before', '2'),
    ]);
    expect(states.get('change')).toMatchObject({
      status: 'READY',
      text: '10',
    });
  });

  it('keeps typed text as it is, with a real minus sign', () => {
    const states = evaluate([
      typed('a', '0.10'),
      typed('b', '-3'),
      typed('c', '1.8 to 2.7'),
    ]);
    expect(
      [...states.values()].map((state) => 'text' in state && state.text),
    ).toEqual(['0.10', '\u22123', '1.8 to 2.7']);
  });

  it('reports circles, unknown names and words in a calculation', () => {
    const states = evaluate([
      formula('a', 'b + 1'),
      formula('b', 'a + 1'),
      formula('c', 'nobody * 2'),
      typed('word', 'autumn'),
      formula('d', 'word * 2'),
      formula('e', 'c + 1'),
    ]);
    const reason = (name: string) => {
      const state = states.get(name);
      return state?.status === 'MISSING' ? state.reason : undefined;
    };
    expect(reason('a')).toContain('worked out from itself: a → b → a');
    expect(reason('b')).toContain('worked out from itself');
    expect(reason('c')).toContain('no number called “nobody”');
    expect(reason('d')).toContain('is text');
    expect(reason('e')).toContain('“c” has no value');
  });

  it('refuses two numbers of one name', () => {
    expect(evaluate([typed('a', '1'), typed('a', '2')]).get('a')).toMatchObject(
      { status: 'MISSING' },
    );
  });

  it('prints the stored number and says when the data moved on', () => {
    const stored = mean({ result: 14 });
    expect(
      evaluate([stored], { datasets: [datasetOf(FILTER_TABLE)] }).get(
        'mean_abs',
      ),
    ).toEqual({ status: 'READY', text: '14.0', result: 14 });
    expect(
      evaluate([stored], {
        datasets: [datasetOf('absorption\n20\n22')],
      }).get('mean_abs'),
    ).toEqual({
      status: 'STALE',
      text: '14.0',
      result: 14,
      reason: '“Made-up filters” now gives 21.0.',
    });
    // Not looked at is not the same as gone.
    expect(
      evaluate([stored], { datasets: undefined }).get('mean_abs'),
    ).toMatchObject({ status: 'READY' });
    expect(evaluate([stored]).get('mean_abs')).toMatchObject({
      status: 'STALE',
      reason: 'Its dataset is no longer in the workspace.',
    });
    expect(evaluate([mean()]).get('mean_abs')).toMatchObject({
      status: 'MISSING',
    });
  });

  it('passes on that a number is out of date', () => {
    const states = evaluate(
      [mean({ result: 14 }), formula('twice', 'mean_abs * 2')],
      { datasets: [datasetOf('absorption\n20')] },
    );
    expect(states.get('twice')).toMatchObject({
      status: 'STALE',
      text: '28',
      reason: 'It uses mean_abs, which is out of date.',
    });
  });

  it("uses GraphKit's own fit, and notices when its points change", async () => {
    const points: [number, number][] = Array.from({ length: 10 }, (_, x) => [
      x,
      3 * x + (x % 3),
    ]);
    const source = scatterSource(points);
    const [series] = readChartPanels(source)?.[0]?.series ?? [];
    const { readFit } = await loadLinkedDataTools();
    const expected = seriesFit(series as Parameters<typeof seriesFit>[0]);
    expect(readFit(series, 'SLOPE')).toEqual({ value: expected.slope });
    expect(readFit(series, 'SLOPE_INTERVAL')).toEqual({
      value: expected.ci?.slope,
    });
    expect(readFit(series, 'RMSE')).toEqual({ value: expected.rmse });
    expect(
      readFit({ ...series, points: points.slice(0, 4) }, 'SLOPE_LOW'),
    ).toEqual({ problem: expect.stringContaining('8 to 50,000 points') });

    const slope = value(
      'slope',
      {
        kind: 'FIT',
        figureKey: 'fig-1',
        panel: 0,
        series: 0,
        seriesName: 'North',
        quantity: 'SLOPE',
      },
      { result: expected.slope, input: seriesInputFingerprint(series) },
    );
    const figure = { id: 'figure-1', refKey: 'fig-1', diagramSource: source };
    expect(evaluate([slope], { figures: [figure] }).get('slope')).toMatchObject(
      {
        status: 'READY',
      },
    );
    expect(
      evaluate([slope], {
        figures: [
          {
            ...figure,
            diagramSource: scatterSource([
              [1, 1],
              [2, 3],
              [3, 3],
            ]),
          },
        ],
      }).get('slope'),
    ).toMatchObject({ status: 'STALE' });
    expect(evaluate([slope]).get('slope')).toMatchObject({
      status: 'STALE',
      reason: 'The figure #fig-1 is gone.',
    });
  });

  it('says where a number comes from', () => {
    expect(
      describeValueOrigin(
        mean({
          note: 'Blanks subtracted.',
          source: {
            kind: 'DATASET',
            datasetId: 'dataset-1',
            statistic: 'MEAN',
            column: 'absorption',
            filters: [{ column: 'site', operator: 'EQUALS', value: 'North' }],
          },
        }),
        [datasetOf('')],
      ),
    ).toBe(
      'Mean of absorption in Made-up filters, where site is North. Blanks subtracted.',
    );
  });
});

describe('the stored numbers', () => {
  it('come back the same, without entries that do not hold together', () => {
    const values = [mean({ result: 14, note: 'n' }), formula('a', '1 + 1')];
    const stored = JSON.stringify([
      ...JSON.parse(serializeNamedValues(values)),
      { name: '__proto__', source: { kind: 'TYPED', text: '1' } },
      { name: 'x y', source: { kind: 'TYPED', text: '1' } },
      { name: 'z', source: { kind: 'SCRIPT', code: 'alert(1)' } },
      null,
    ]);
    const read = parseNamedValues(stored);
    expect(read.map(({ name }) => name)).toEqual(['mean_abs', 'a']);
    expect(read[0]).toMatchObject({ result: 14, note: 'n' });
    expect(parseNamedValues('not json')).toEqual([]);
    expect(serializeNamedValues([])).toBe('');
  });
});
