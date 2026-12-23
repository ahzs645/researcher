import {
  listRemovableSavePoints,
  summarizeSavePoint,
} from '@/local-db/research/history/researchHistorySummary';
import {
  type SavePoint,
  type SavePointKind,
  type SavePointRecords,
} from '@/local-db/research/history/researchHistoryTypes';

const savePoint = (
  id: string,
  kind: SavePointKind,
  records: SavePointRecords = {},
): SavePoint => ({
  format: 'researcher-history',
  schemaVersion: 1,
  id,
  manuscriptId: 'manuscript-1',
  parentIds: [],
  kind,
  message: '',
  createdAt: '2026-01-01T00:00:00.000Z',
  records,
});

describe('listRemovableSavePoints', () => {
  it('keeps every manual one, the ten newest automatic ones and the head', () => {
    const automatic = Array.from({ length: 14 }, (_, index) =>
      savePoint(`auto-${index}`, 'EXPORT'),
    );
    const savePoints = [
      ...automatic.slice(0, 6),
      savePoint('mine-new', 'MANUAL'),
      ...automatic.slice(6),
      savePoint('mine-old', 'MANUAL'),
    ];
    expect(
      listRemovableSavePoints(savePoints, 'auto-12').map(({ id }) => id),
    ).toEqual(['auto-10', 'auto-11', 'auto-13']);
    expect(listRemovableSavePoints(automatic.slice(0, 10), 'auto-0')).toEqual(
      [],
    );
  });
});

describe('summarizeSavePoint', () => {
  const first = savePoint('first', 'MANUAL', {
    manuscript: { 'manuscript-1': 'a' },
    manuscriptSection: { one: 'a', two: 'a' },
  });

  it('counts what changed, was added or was removed', () => {
    const second = savePoint('second', 'MANUAL', {
      manuscript: { 'manuscript-1': 'b' },
      manuscriptSection: { one: 'b', three: 'a' },
      figure: { map: 'a' },
    });
    expect(summarizeSavePoint(second, first)).toBe(
      'Changed: paper details, 3 sections, 1 figure',
    );
  });

  it('describes the first one and one that equals its neighbour', () => {
    expect(summarizeSavePoint(first, undefined)).toBe(
      'First save point: paper details, 2 sections',
    );
    expect(summarizeSavePoint(first, first)).toBe(
      'Same as the save point before it',
    );
  });
});
