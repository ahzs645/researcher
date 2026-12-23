import {
  type ContentHash,
  type RemovedSavePoint,
  type SavePoint,
} from '@/local-db/research/history/researchHistoryTypes';

// Both copies' save points together, kept and removed.
export type SavePointGraph = {
  kept: Map<ContentHash, SavePoint>;
  removed: Map<ContentHash, RemovedSavePoint>;
};

export const buildSavePointGraph = (
  savePoints: SavePoint[],
  removedSavePoints: RemovedSavePoint[],
): SavePointGraph => ({
  kept: new Map(savePoints.map((savePoint) => [savePoint.id, savePoint])),
  removed: new Map(removedSavePoints.map((removed) => [removed.id, removed])),
});

export const listLineage = (
  graph: SavePointGraph,
  head: ContentHash | undefined,
): Set<ContentHash> => {
  const lineage = new Set<ContentHash>();
  const pending = head === undefined ? [] : [head];
  while (pending.length > 0) {
    const id = pending.pop() as ContentHash;
    if (lineage.has(id)) continue;
    lineage.add(id);
    pending.push(
      ...(graph.kept.get(id)?.parentIds ??
        graph.removed.get(id)?.parentIds ??
        []),
    );
  }
  return lineage;
};

// The newest version both copies had. A removed save point still leads back to
// older ones but no longer says what the paper was, so it cannot be the answer.
export const findSharedSavePoint = (
  graph: SavePointGraph,
  mineHead: ContentHash | undefined,
  theirsHead: ContentHash | undefined,
): SavePoint | undefined => {
  const mine = listLineage(graph, mineHead);
  let shared: SavePoint | undefined;
  for (const id of listLineage(graph, theirsHead)) {
    const savePoint = mine.has(id) ? graph.kept.get(id) : undefined;
    // A save point is always later than its ancestors, so the latest shared one
    // is never an ancestor of another.
    if (
      savePoint !== undefined &&
      (shared === undefined || savePoint.createdAt > shared.createdAt)
    ) {
      shared = savePoint;
    }
  }
  return shared;
};
