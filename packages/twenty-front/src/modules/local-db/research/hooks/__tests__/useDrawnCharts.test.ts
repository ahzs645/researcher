import { renderHook, waitFor } from '@testing-library/react';

import { useDrawnCharts } from '@/local-db/research/hooks/useDrawnCharts';
import { manuscriptChartLibrary } from '@/local-db/research/manuscript/manuscriptChartLibrary';
import { numberAssets } from '@/local-db/research/manuscript/manuscriptNumbering';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const CHART =
  '{"kind":"xy","version":1,"series":[{"name":"A","points":[[1,2],[2,3]]}],"options":{"view":"scatter","legend":"none","width":900,"height":480}}';

const figures: FigureLike[] = [
  {
    id: 'imported',
    imageSource: 'DIAGRAM',
    imageUrl: PNG,
    diagramSource: CHART,
  },
  {
    id: 'newer',
    imageSource: 'DIAGRAM',
    imageUrl: PNG,
    diagramSource: '{"kind":"xy","version":99}',
  },
  {
    id: 'uploaded',
    imageSource: 'UPLOAD',
    imageUrl: PNG,
    diagramSource: CHART,
  },
];

describe('useDrawnCharts', () => {
  it('should count a chart imported with a preview as a chart, and leave other pictures', async () => {
    const { result } = renderHook(() => useDrawnCharts(figures));
    await waitFor(() =>
      expect(result.current[0]).not.toHaveProperty('imageUrl'),
    );
    expect(result.current.slice(1)).toEqual(figures.slice(1));
    expect(
      manuscriptChartLibrary(numberAssets(result.current, {})).map(
        ({ id }) => id,
      ),
    ).toEqual(['imported']);
  });
});
