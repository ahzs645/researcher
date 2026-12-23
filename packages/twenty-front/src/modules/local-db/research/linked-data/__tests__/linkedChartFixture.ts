import { type LinkedDataset } from '@/local-db/research/linked-data/namedValues';

// Made-up readings. None of them comes from a real instrument.

export const datasetOf = (
  dataTable: string,
  fields: Partial<LinkedDataset> = {},
): LinkedDataset => ({
  id: 'dataset-1',
  name: 'Made-up filters',
  dataTable,
  ...fields,
});

export const FILTER_TABLE = [
  'site,loading,absorption,error,low,high',
  ...Array.from({ length: 12 }, (_, index) => {
    const loading = index + 1;
    const absorption = 2 * loading + 1 + (index % 2 === 0 ? 0.2 : -0.2);
    return [
      index < 8 ? 'North' : 'South',
      loading,
      absorption.toFixed(1),
      0.3,
      (absorption - 0.5).toFixed(1),
      (absorption + 0.4).toFixed(1),
    ].join(',');
  }),
].join('\n');

export const scatterSource = (
  points: [number, number][] = [
    [1, 1],
    [2, 2],
    [3, 4],
  ],
): string =>
  JSON.stringify({
    kind: 'xy',
    version: 1,
    series: [
      { name: 'North', points, fit: { method: 'ols' } },
      {
        name: 'Line',
        points: [
          [0, 0],
          [5, 5],
        ],
        draw: 'line',
      },
    ],
    options: {
      view: 'scatter',
      legend: 'none',
      width: 900,
      height: 480,
      xLabel: 'Loading',
      yLabel: 'Absorption',
    },
  });
