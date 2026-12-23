import type Dexie from 'dexie';

import {
  canonicalJson,
  hashText,
} from '@/local-db/research/history/researchHistoryHash';
import {
  isLiveRecord,
  readPaperRecords,
} from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  buildSavePointContent,
  createSavePoint,
} from '@/local-db/research/history/researchHistorySavePoints';
import { type PersistentResearchHistoryStore } from '@/local-db/research/history/researchHistoryStore';
import {
  type ContentHash,
  RESEARCH_HISTORY_FORMAT,
  RESEARCH_HISTORY_VERSION,
  type SavePoint,
  type StoredObject,
} from '@/local-db/research/history/researchHistoryTypes';

import {
  type IncomingHistory,
  type IncomingWorkspace,
} from './incomingWorkspace';
import {
  buildSavePointGraph,
  findSharedSavePoint,
  listLineage,
  type SavePointGraph,
} from './sharedSavePoint';

const OBJECT_BATCH_BYTES = 16_000_000;

// Both copies' histories, by paper. Read once, used for the whole import.
export const readSavePointGraph = async (
  history: PersistentResearchHistoryStore,
  incoming: IncomingHistory,
): Promise<SavePointGraph> => {
  const savePoints = [...incoming.savePoints];
  const removed = [...incoming.removedSavePoints];
  for (const manuscriptId of await history.listManuscriptIds()) {
    savePoints.push(...(await history.listSavePoints(manuscriptId)));
    removed.push(...(await history.listRemovedSavePoints(manuscriptId)));
  }
  return buildSavePointGraph(savePoints, removed);
};

export const readSharedRecords = async (
  history: PersistentResearchHistoryStore,
  incoming: IncomingHistory,
): Promise<(manuscriptId: string) => SavePoint['records'] | undefined> => {
  const graph = await readSavePointGraph(history, incoming);
  const shared = new Map<string, SavePoint['records']>();
  for (const [manuscriptId, theirsHead] of Object.entries(incoming.heads)) {
    const savePoint = findSharedSavePoint(
      graph,
      await history.getHead(manuscriptId),
      theirsHead,
    );
    if (savePoint !== undefined) shared.set(manuscriptId, savePoint.records);
  }
  return (manuscriptId) => shared.get(manuscriptId);
};

// Adds what is not here yet. Nothing in the workspace refers to it until a
// head moves, so stopping halfway leaves the papers and their history intact.
export const addIncomingHistory = async (
  history: PersistentResearchHistoryStore,
  incoming: IncomingHistory,
): Promise<void> => {
  let batch: StoredObject[] = [];
  let batchBytes = 0;
  const flush = async () => {
    if (batch.length > 0) await history.putObjects(batch);
    batch = [];
    batchBytes = 0;
  };
  // Save points the author removed here to free space stay removed.
  const removedHere = new Set<ContentHash>();
  for (const manuscriptId of new Set(
    incoming.savePoints.map((savePoint) => savePoint.manuscriptId),
  )) {
    for (const { id } of await history.listRemovedSavePoints(manuscriptId)) {
      removedHere.add(id);
    }
  }
  const missing: SavePoint[] = [];
  for (const savePoint of incoming.savePoints) {
    if (
      !removedHere.has(savePoint.id) &&
      (await history.getSavePoint(savePoint.id)) === undefined
    ) {
      missing.push(savePoint);
    }
  }
  if (missing.length > 0) {
    for (const hash of incoming.objectHashes) {
      const storedObject = await incoming.getObject(hash);
      batch.push(storedObject);
      batchBytes +=
        storedObject.kind === 'ASSET'
          ? storedObject.bytes.length
          : storedObject.json.length;
      if (batchBytes >= OBJECT_BATCH_BYTES) await flush();
    }
    await flush();
  }
  await history.putRemovedSavePoints(incoming.removedSavePoints);
  for (const savePoint of missing) await history.putSavePoint(savePoint);
};

const isLivePaper = async (
  database: Dexie,
  manuscriptId: string,
): Promise<boolean> =>
  isLiveRecord(await database.table('manuscript').get(manuscriptId));

export const savePapersBeforeImport = async ({
  database,
  history,
  manuscriptIds,
  message,
  now,
}: {
  database: Dexie;
  history: PersistentResearchHistoryStore;
  manuscriptIds: Iterable<string>;
  message: string;
  now: () => Date;
}): Promise<void> => {
  for (const manuscriptId of manuscriptIds) {
    if (!(await isLivePaper(database, manuscriptId))) continue;
    await createSavePoint({
      store: history,
      manuscriptId,
      paperRecords: await readPaperRecords(database, manuscriptId),
      kind: 'BEFORE_IMPORT',
      message,
      now,
    });
  }
};

// Joins two lines of history: the paper as it now is, made from both.
const commitMergedPaper = async ({
  history,
  manuscriptId,
  parents,
  content,
  message,
  now,
}: {
  history: PersistentResearchHistoryStore;
  manuscriptId: string;
  parents: [SavePoint, SavePoint];
  content: Awaited<ReturnType<typeof buildSavePointContent>>;
  message: string;
  now: () => Date;
}): Promise<void> => {
  const unsigned: Omit<SavePoint, 'id'> = {
    format: RESEARCH_HISTORY_FORMAT,
    schemaVersion: RESEARCH_HISTORY_VERSION,
    manuscriptId,
    parentIds: parents.map(({ id }) => id),
    kind: 'AFTER_IMPORT',
    message,
    createdAt: new Date(
      Math.max(
        now().getTime(),
        ...parents.map(({ createdAt }) => Date.parse(createdAt) + 1),
      ),
    ).toISOString(),
    records: content.records,
  };
  await history.commitSavePoint(
    { ...unsigned, id: await hashText(canonicalJson(unsigned)) },
    content.objects,
  );
};

export const savePaperAfterImport = async ({
  database,
  history,
  incoming,
  graph,
  manuscriptId,
  message,
  now,
}: {
  database: Dexie;
  history: PersistentResearchHistoryStore;
  incoming: Pick<IncomingWorkspace, 'history'>;
  graph: SavePointGraph;
  manuscriptId: string;
  message: string;
  now: () => Date;
}): Promise<void> => {
  const theirsHead: ContentHash | undefined =
    incoming.history.heads[manuscriptId];
  const mineHead = await history.getHead(manuscriptId);

  if (theirsHead !== undefined && theirsHead !== mineHead) {
    if (
      mineHead === undefined ||
      listLineage(graph, theirsHead).has(mineHead)
    ) {
      // Theirs continues from ours, so ours simply catches up.
      await history.setHead(manuscriptId, theirsHead);
    } else if (!listLineage(graph, mineHead).has(theirsHead)) {
      const mine = await history.getSavePoint(mineHead);
      const theirs = await history.getSavePoint(theirsHead);
      if (
        mine !== undefined &&
        theirs !== undefined &&
        (await isLivePaper(database, manuscriptId))
      ) {
        await commitMergedPaper({
          history,
          manuscriptId,
          parents: [mine, theirs],
          content: await buildSavePointContent(
            await readPaperRecords(database, manuscriptId),
          ),
          message,
          now,
        });
        return;
      }
    }
  }
  if (!(await isLivePaper(database, manuscriptId))) return;
  await createSavePoint({
    store: history,
    manuscriptId,
    paperRecords: await readPaperRecords(database, manuscriptId),
    kind: 'AFTER_IMPORT',
    message,
    now,
  });
};
