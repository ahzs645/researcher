import {
  parseDataLinks,
  type SeriesLink,
  serializeDataLinks,
} from '@/local-db/research/linked-data/chartLinkTypes';
import {
  combineDataLinks,
  combineFitFigures,
  moveFitValues,
  renameFitFigures,
} from '@/local-db/research/linked-data/moveFigureLinks';
import {
  parseNamedValues,
  serializeNamedValues,
} from '@/local-db/research/linked-data/namedValueStore';

const link = (seriesName: string, panel = 0): SeriesLink => ({
  panel,
  series: 0,
  seriesName,
  datasetId: 'dataset-1',
  x: 'a',
  y: 'b',
  filters: [],
  input: 'i',
  drawn: 'd',
});

const slopeOf = (figureKey: string, panel = 0) =>
  serializeNamedValues([
    {
      name: 'slope',
      source: {
        kind: 'FIT',
        figureKey,
        quantity: 'SLOPE',
        panel,
        series: 0,
        seriesName: 'North',
      },
      format: { rounding: 'PLAIN' },
    },
  ]);

const placeOf = (stored: string | null) => {
  const [value] = parseNamedValues(stored);
  return value?.source.kind === 'FIT'
    ? [value.source.figureKey, value.source.panel]
    : undefined;
};

describe('moveFigureLinks', () => {
  it('puts the links of each chart on its panel of the combined figure', () => {
    const combined = combineDataLinks([
      {
        dataLinks: serializeDataLinks([link('one'), link('two', 1)]),
        panelCount: 2,
      },
      { dataLinks: null, panelCount: 1 },
      { dataLinks: serializeDataLinks([link('four')]), panelCount: 1 },
    ]);
    expect(
      parseDataLinks(combined).map(({ seriesName, panel }) => [
        seriesName,
        panel,
      ]),
    ).toEqual([
      ['one', 0],
      ['two', 1],
      ['four', 3],
    ]);
  });

  it('keeps a number on its chart when that becomes a panel', () => {
    const move = combineFitFigures(
      [
        { figureKey: 'first', panelCount: 2 },
        { figureKey: 'second', panelCount: 1 },
      ],
      'both',
    );
    expect(placeOf(moveFitValues(slopeOf('Second'), move))).toEqual([
      'both',
      2,
    ]);
    expect(moveFitValues(slopeOf('elsewhere'), move)).toBeNull();
  });

  it('follows a figure that gets another key', () => {
    const move = renameFitFigures(new Map([['old', 'new']]));
    expect(placeOf(moveFitValues(slopeOf('old', 1), move))).toEqual(['new', 1]);
  });
});
