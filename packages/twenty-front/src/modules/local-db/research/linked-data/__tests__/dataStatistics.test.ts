import {
  computeStatistic,
  type StatisticRequest,
} from '@/local-db/research/linked-data/dataStatistics';
import { parseTableText } from '@/local-db/research/linked-data/dataTable';

// Expected values from Python's `statistics` module (fmean, median, stdev and
// quantiles with method="inclusive"), not from this code.
const READINGS = [2.31, 0.87, 14.2, 3.3, -1.05, 7.77, 0.004, 5.5, 3.3, 1000];

const table = parseTableText(
  [
    'site,fe,flag',
    ...READINGS.map((value, index) => `${index < 5 ? 'A' : 'B'},${value},ok`),
    'B,,missing',
    'B,NA,missing',
  ].join('\n'),
);

const valueOf = (request: StatisticRequest) => {
  const result = computeStatistic(table, request);
  if ('problem' in result) throw new Error(result.problem);
  return result.value as number;
};

describe('computeStatistic', () => {
  it('agrees with independently computed statistics', () => {
    const column = 'fe';
    expect(valueOf({ statistic: 'MEAN', column })).toBeCloseTo(103.6204, 10);
    expect(valueOf({ statistic: 'MEDIAN', column })).toBeCloseTo(3.3, 12);
    expect(valueOf({ statistic: 'SD', column })).toBeCloseTo(
      314.9866602915114,
      9,
    );
    expect(valueOf({ statistic: 'SUM', column })).toBeCloseTo(1036.204, 9);
    expect(valueOf({ statistic: 'MIN', column })).toBe(-1.05);
    expect(valueOf({ statistic: 'MAX', column })).toBe(1000);
    expect(
      valueOf({ statistic: 'PERCENTILE', percentile: 10, column }),
    ).toBeCloseTo(-0.1014, 12);
    expect(
      valueOf({ statistic: 'PERCENTILE', percentile: 97.5, column }),
    ).toBeCloseTo(778.195, 9);
  });

  it('counts rows, and readings of a column without its empty cells', () => {
    expect(valueOf({ statistic: 'COUNT' })).toBe(12);
    expect(valueOf({ statistic: 'COUNT', column: 'fe' })).toBe(10);
  });

  it('uses the rows every filter keeps', () => {
    const filters = [
      { column: 'site', operator: 'EQUALS' as const, value: 'A' },
      { column: 'fe', operator: 'GREATER' as const, value: '1' },
    ];
    expect(valueOf({ statistic: 'COUNT', filters })).toBe(3);
    expect(valueOf({ statistic: 'MAX', column: 'fe', filters })).toBe(14.2);
  });

  it('reads one cell, as text or as a number', () => {
    const site = parseTableText('site\tn\nNorth\t12\nSouth\t9');
    const filters = [{ column: 'n', operator: 'EQUALS' as const, value: '12' }];
    expect(
      computeStatistic(site, { statistic: 'CELL', column: 'site', filters }),
    ).toEqual({ value: 'North' });
    expect(
      computeStatistic(site, { statistic: 'CELL', column: 'site' }),
    ).toEqual({ problem: expect.stringContaining('2 rows') });
  });

  it('refuses text among the numbers instead of leaving it out silently', () => {
    const detection = parseTableText('fe\n1\n<0.5\n3');
    expect(
      computeStatistic(detection, { statistic: 'MEAN', column: 'fe' }),
    ).toEqual({ problem: expect.stringContaining('“<0.5” in row 2') });
    expect(
      computeStatistic(detection, {
        statistic: 'MEAN',
        column: 'fe',
        filters: [{ column: 'fe', operator: 'IS_NUMBER' }],
      }),
    ).toEqual({ value: 2 });
  });

  it('says what is wrong with a column, a filter or too few readings', () => {
    expect(
      computeStatistic(table, { statistic: 'MEAN', column: 'Fe' }),
    ).toEqual({ problem: 'There is no column “Fe”.' });
    expect(
      computeStatistic(table, {
        statistic: 'MEAN',
        column: 'fe',
        filters: [{ column: 'fe', operator: 'LESS', value: 'low' }],
      }),
    ).toEqual({
      problem: expect.stringContaining('neither a number nor a date'),
    });
    expect(
      computeStatistic(parseTableText('a\n1'), {
        statistic: 'SD',
        column: 'a',
      }),
    ).toEqual({ problem: expect.stringContaining('two readings') });
  });

  it('compares dates written year first', () => {
    const days = parseTableText(
      'day,v\n2024-01-05,1\n2024-02-05,2\n2024-02-20,3',
    );
    expect(
      computeStatistic(days, {
        statistic: 'SUM',
        column: 'v',
        filters: [{ column: 'day', operator: 'AT_LEAST', value: '2024-02-05' }],
      }),
    ).toEqual({ value: 5 });
  });
});
