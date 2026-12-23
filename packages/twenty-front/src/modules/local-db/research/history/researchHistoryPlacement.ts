import { type DataSourceRecord } from 'twenty-shared/data-source';

const orderOf = (record: DataSourceRecord): number =>
  typeof record.orderIndex === 'number'
    ? record.orderIndex
    : Number.MAX_SAFE_INTEGER;

const placementOf = (record: DataSourceRecord): string =>
  typeof record.placement === 'string' ? record.placement : 'MAIN';

// Puts one restored section or figure back behind the part it used to follow.
// Its old order number alone would not do: parts swap numbers when they move,
// so another one may hold it now. Returns the record and every neighbour that
// had to make room.
export const placeRestoredRecord = (
  record: DataSourceRecord,
  currentRecords: DataSourceRecord[],
  savedRecords: DataSourceRecord[],
): DataSourceRecord[] => {
  const inSamePart = (records: DataSourceRecord[]) =>
    records
      .filter((candidate) => placementOf(candidate) === placementOf(record))
      .sort((first, second) => orderOf(first) - orderOf(second));
  const current = inSamePart(currentRecords);
  const saved = inSamePart(savedRecords);
  const savedIds = new Set(saved.map(({ id }) => id));
  const currentIds = new Set(current.map(({ id }) => id));
  const previousKept = (
    records: DataSourceRecord[],
    isKept: (id: string) => boolean,
  ) =>
    records
      .slice(
        0,
        records.findIndex(({ id }) => id === record.id),
      )
      .filter(({ id }) => isKept(id))
      .at(-1)?.id;
  const savedPrevious = previousKept(saved, (id) => currentIds.has(id));

  const existing = current.find(({ id }) => id === record.id);
  if (
    existing !== undefined &&
    previousKept(current, (id) => savedIds.has(id)) === savedPrevious
  ) {
    return [{ ...record, orderIndex: existing.orderIndex }];
  }

  const others = current.filter(({ id }) => id !== record.id);
  const position = others.findIndex(({ id }) => id === savedPrevious) + 1;
  const previousOrder = position === 0 ? -1 : orderOf(others[position - 1]);
  const nextOrder = others[position]?.orderIndex;
  const fits =
    typeof record.orderIndex === 'number' &&
    record.orderIndex > previousOrder &&
    (typeof nextOrder !== 'number' || record.orderIndex < nextOrder);
  if (fits) return [record];

  const placed = [{ ...record, orderIndex: previousOrder + 1 }];
  let lastOrder = previousOrder + 1;
  for (const neighbour of others.slice(position)) {
    if (orderOf(neighbour) > lastOrder) break;
    lastOrder += 1;
    placed.push({ ...neighbour, orderIndex: lastOrder });
  }
  return placed;
};
