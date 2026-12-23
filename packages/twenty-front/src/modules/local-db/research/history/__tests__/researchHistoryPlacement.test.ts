import { type DataSourceRecord } from 'twenty-shared/data-source';

import { placeRestoredRecord } from '@/local-db/research/history/researchHistoryPlacement';

const parts = (order: string, placement = 'MAIN'): DataSourceRecord[] =>
  [...order].map((id, orderIndex) => ({ id, orderIndex, placement }));

const orderAfter = (
  id: string,
  saved: DataSourceRecord[],
  current: DataSourceRecord[],
): { order: string; written: number } => {
  const record = saved.find((candidate) => candidate.id === id);
  if (record === undefined) throw new Error('not saved');
  const placed = placeRestoredRecord(record, current, saved);
  const placedById = new Map(placed.map((entry) => [entry.id, entry]));
  const all = [
    ...current.filter((entry) => !placedById.has(entry.id)),
    ...placed,
  ];
  const orders = all.map(({ orderIndex }) => orderIndex);
  expect(new Set(orders).size).toBe(orders.length);
  return {
    order: all
      .sort(
        (first, second) => Number(first.orderIndex) - Number(second.orderIndex),
      )
      .map((entry) => entry.id)
      .join(''),
    written: placed.length,
  };
};

describe('placeRestoredRecord', () => {
  it('moves a part back although another one holds its number', () => {
    expect(orderAfter('b', parts('abcd'), parts('acbd')).order).toBe('abcd');
    expect(orderAfter('a', parts('abcd'), parts('bcda')).order).toBe('abcd');
    expect(orderAfter('d', parts('abcd'), parts('dabc')).order).toBe('abcd');
  });

  it('brings a deleted part back between what is there now', () => {
    expect(orderAfter('c', parts('abcd'), parts('abxd')).order).toBe('abcxd');
    expect(orderAfter('a', parts('ab'), parts('b')).order).toBe('ab');
    expect(orderAfter('c', parts('abc'), parts('')).order).toBe('c');
  });

  it('leaves the order alone when only the text changed', () => {
    expect(orderAfter('b', parts('abc'), parts('xaybc'))).toEqual({
      order: 'xaybc',
      written: 1,
    });
  });

  it('only makes room among parts of the same placement', () => {
    const saved = [...parts('ab'), ...parts('s', 'SUPPLEMENT')];
    const current = [...parts('ba'), ...parts('s', 'SUPPLEMENT')];
    const placed = placeRestoredRecord(saved[1], current, saved);
    expect(placed.map(({ id }) => id)).toEqual(['b']);
  });
});
