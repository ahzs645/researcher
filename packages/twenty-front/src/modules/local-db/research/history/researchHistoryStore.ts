import Dexie, { type Table } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  isStorageFullError,
  ResearchHistoryError,
  STORAGE_FULL_MESSAGE,
} from './researchHistoryErrors';
import { listAssetHashes, verifyStoredObject } from './researchHistoryObjects';
import { belongsToPaper, verifySavePoint } from './researchHistorySavePoints';
import {
  type ContentHash,
  type RemovedSavePoint,
  type ResearchHistoryStore,
  type SavePoint,
  type StoredObject,
} from './researchHistoryTypes';

// Save points live in a database of their own, so the records database needs no
// upgrade for them. It is named after the records it describes: two sets of
// records in one browser, such as the demo's and the user's, never share one.
export const researchHistoryDatabaseName = (
  recordsDatabaseName: string,
): string => `${recordsDatabaseName}-history`;

// Kept apart from the content, so sizes and links are read without loading
// every image.
type ObjectInfo = {
  hash: ContentHash;
  kind: StoredObject['kind'];
  size: number;
  assetHashes: ContentHash[];
};

type Head = { manuscriptId: string; savePointId: ContentHash };

export type HistorySize = { records: number; images: number };

export type HistoryUsage = {
  savePointCount: number;
  // Everything this paper's save points use.
  size: HistorySize;
  // Every paper's history together.
  totalSize: HistorySize;
};

export type PersistentResearchHistoryStore = ResearchHistoryStore & {
  // Writes the parts and the save point and moves the head, or nothing at all.
  // Fails with HEAD_MOVED when another tab saved the paper in the meantime.
  commitSavePoint: (
    savePoint: SavePoint,
    objects: StoredObject[],
  ) => Promise<void>;
  // How much space removing these save points would give back.
  measureRemoval: (ids: ContentHash[]) => Promise<number>;
  // Refuses save points the author made, and the newest one.
  removeAutomaticSavePoints: (ids: ContentHash[]) => Promise<void>;
  getUsage: (manuscriptId: string) => Promise<HistoryUsage>;
  close: () => void;
};

const objectSize = (storedObject: StoredObject): number =>
  storedObject.kind === 'RECORD'
    ? new TextEncoder().encode(storedObject.json).length
    : storedObject.bytes.length;

const describeObject = (storedObject: StoredObject): ObjectInfo => ({
  hash: storedObject.hash,
  kind: storedObject.kind,
  size: objectSize(storedObject),
  assetHashes:
    storedObject.kind === 'RECORD' ? listAssetHashes(storedObject.json) : [],
});

const recordHashesOf = (savePoint: SavePoint): ContentHash[] =>
  Object.values(savePoint.records).flatMap((hashesById) =>
    Object.values(hashesById),
  );

const manifestSize = (savePoint: SavePoint): number =>
  JSON.stringify(savePoint).length;

const withPlainStorageErrors = async <TResult>(
  operation: () => Promise<TResult>,
): Promise<TResult> => {
  try {
    return await operation();
  } catch (error) {
    if (isStorageFullError(error)) {
      throw new ResearchHistoryError('STORAGE_FULL', STORAGE_FULL_MESSAGE);
    }
    throw error;
  }
};

export const createResearchHistoryStore = (
  databaseName: string,
): PersistentResearchHistoryStore => {
  const database = new Dexie(databaseName);
  database.version(1).stores({
    objectContent: '&hash',
    objectInfo: '&hash',
    savePoint: '&id, manuscriptId',
    removedSavePoint: '&id, manuscriptId',
    head: '&manuscriptId',
  });
  database.on('versionchange', () => database.close());

  const objectContent: Table<StoredObject, string> =
    database.table('objectContent');
  const objectInfo: Table<ObjectInfo, string> = database.table('objectInfo');
  const savePoints: Table<SavePoint, string> = database.table('savePoint');
  const removedSavePoints: Table<RemovedSavePoint, string> =
    database.table('removedSavePoint');
  const heads: Table<Head, string> = database.table('head');

  // Call inside a transaction.
  const writeNewObjects = async (objects: StoredObject[]) => {
    const known = new Set(
      await objectInfo
        .where('hash')
        .anyOf(objects.map(({ hash }) => hash))
        .primaryKeys(),
    );
    const added = objects.filter(({ hash }) => !known.has(hash));
    await objectContent.bulkPut(added);
    await objectInfo.bulkPut(added.map(describeObject));
  };

  // Call inside a transaction.
  const requireParentsAndObjects = async (savePoint: SavePoint) => {
    for (const parentId of savePoint.parentIds) {
      const parent =
        (await savePoints.get(parentId)) ??
        (await removedSavePoints.get(parentId));
      if (parent?.manuscriptId !== savePoint.manuscriptId) {
        throw new ResearchHistoryError(
          'DAMAGED',
          'The save point before this one is missing, so it was not added.',
        );
      }
    }
    const recordInfos = await objectInfo.bulkGet(recordHashesOf(savePoint));
    const assetInfos = await objectInfo.bulkGet([
      ...new Set(recordInfos.flatMap((info) => info?.assetHashes ?? [])),
    ]);
    if (
      recordInfos.some((info) => info?.kind !== 'RECORD') ||
      assetInfos.some((info) => info?.kind !== 'ASSET')
    ) {
      throw new ResearchHistoryError(
        'DAMAGED',
        'Part of this save point is missing, so it was not added.',
      );
    }
  };

  const getObject = (hash: ContentHash) => objectContent.get(hash);

  const requireOwnRecords = async (savePoint: SavePoint) => {
    for (const [objectName, hashesById] of Object.entries(savePoint.records)) {
      for (const [recordId, hash] of Object.entries(hashesById)) {
        const storedObject = await getObject(hash);
        if (storedObject?.kind !== 'RECORD') continue;
        const record = JSON.parse(storedObject.json) as DataSourceRecord;
        if (
          record.id !== recordId ||
          !belongsToPaper(objectName, record, savePoint.manuscriptId)
        ) {
          throw new ResearchHistoryError(
            'DAMAGED',
            'This save point names a record that belongs elsewhere, so it was not added.',
          );
        }
      }
    }
  };

  const infosUsedBy = async (
    points: SavePoint[],
  ): Promise<Map<ContentHash, ObjectInfo>> => {
    const used = new Map<ContentHash, ObjectInfo>();
    const collect = async (hashes: ContentHash[]) => {
      const missing = [...new Set(hashes)].filter((hash) => !used.has(hash));
      for (const info of await objectInfo.bulkGet(missing)) {
        if (info !== undefined) used.set(info.hash, info);
      }
    };
    await collect(points.flatMap(recordHashesOf));
    await collect([...used.values()].flatMap(({ assetHashes }) => assetHashes));
    return used;
  };

  const sizeOf = (
    infos: Iterable<ObjectInfo>,
    points: SavePoint[],
  ): HistorySize => {
    const size: HistorySize = {
      records: points.reduce((sum, point) => sum + manifestSize(point), 0),
      images: 0,
    };
    for (const info of infos) {
      size[info.kind === 'ASSET' ? 'images' : 'records'] += info.size;
    }
    return size;
  };

  // What stays once `ids` are gone, and what only they were using.
  const planRemoval = async (ids: ContentHash[]) => {
    const removedIds = new Set(ids);
    const all = await savePoints.toArray();
    const removed = all.filter(({ id }) => removedIds.has(id));
    const kept = all.filter(({ id }) => !removedIds.has(id));
    const keptInfos = await infosUsedBy(kept);
    const unusedInfos = [...(await infosUsedBy(removed)).values()].filter(
      ({ hash }) => !keptInfos.has(hash),
    );
    return { removed, unusedInfos };
  };

  return {
    putObjects: async (objects) => {
      for (const storedObject of objects) {
        await verifyStoredObject(storedObject);
      }
      await withPlainStorageErrors(() =>
        database.transaction('rw', objectContent, objectInfo, () =>
          writeNewObjects(objects),
        ),
      );
    },

    getObject,

    putSavePoint: async (savePoint) => {
      await verifySavePoint(savePoint);
      await requireOwnRecords(savePoint);
      await withPlainStorageErrors(() =>
        database.transaction(
          'rw',
          objectInfo,
          savePoints,
          removedSavePoints,
          async () => {
            await requireParentsAndObjects(savePoint);
            await savePoints.put(savePoint);
            await removedSavePoints.delete(savePoint.id);
          },
        ),
      );
    },

    commitSavePoint: (savePoint, objects) =>
      withPlainStorageErrors(() =>
        database.transaction(
          'rw',
          [objectContent, objectInfo, savePoints, removedSavePoints, heads],
          async () => {
            const head = await heads.get(savePoint.manuscriptId);
            if (head?.savePointId !== savePoint.parentIds[0]) {
              throw new ResearchHistoryError(
                'HEAD_MOVED',
                'This paper was saved in another tab at the same time. Try again.',
              );
            }
            await writeNewObjects(objects);
            await requireParentsAndObjects(savePoint);
            await savePoints.put(savePoint);
            await heads.put({
              manuscriptId: savePoint.manuscriptId,
              savePointId: savePoint.id,
            });
          },
        ),
      ),

    getSavePoint: (id) => savePoints.get(id),

    listSavePoints: async (manuscriptId) =>
      (
        await savePoints.where('manuscriptId').equals(manuscriptId).toArray()
      ).sort((first, second) =>
        first.createdAt < second.createdAt
          ? 1
          : first.createdAt > second.createdAt
            ? -1
            : 0,
      ),

    putRemovedSavePoints: (removed) =>
      withPlainStorageErrors(() =>
        database.transaction('rw', savePoints, removedSavePoints, async () => {
          const stillHere = new Set(
            await savePoints
              .where('id')
              .anyOf(removed.map(({ id }) => id))
              .primaryKeys(),
          );
          await removedSavePoints.bulkPut(
            removed.filter(({ id }) => !stillHere.has(id)),
          );
        }),
      ),

    listRemovedSavePoints: (manuscriptId) =>
      removedSavePoints.where('manuscriptId').equals(manuscriptId).toArray(),

    listManuscriptIds: async () =>
      (await savePoints.orderBy('manuscriptId').uniqueKeys()).map(String),

    getHead: async (manuscriptId) =>
      (await heads.get(manuscriptId))?.savePointId,

    setHead: (manuscriptId, id) =>
      withPlainStorageErrors(() =>
        database.transaction('rw', savePoints, heads, async () => {
          const savePoint = await savePoints.get(id);
          if (savePoint?.manuscriptId !== manuscriptId) {
            throw new ResearchHistoryError(
              'NOT_FOUND',
              'That save point is not part of this paper’s history.',
            );
          }
          await heads.put({ manuscriptId, savePointId: id });
        }),
      ),

    measureRemoval: async (ids) => {
      const { removed, unusedInfos } = await planRemoval(ids);
      const { records, images } = sizeOf(unusedInfos, removed);
      return records + images;
    },

    removeAutomaticSavePoints: (ids) =>
      database.transaction(
        'rw',
        [objectContent, objectInfo, savePoints, removedSavePoints, heads],
        async () => {
          const { removed, unusedInfos } = await planRemoval(ids);
          const headIds = new Set(
            (await heads.toArray()).map(({ savePointId }) => savePointId),
          );
          if (
            removed.some(({ id, kind }) => kind === 'MANUAL' || headIds.has(id))
          ) {
            throw new ResearchHistoryError(
              'NOT_FOUND',
              'Save points you made, and the newest one, are never removed.',
            );
          }
          const removedAt = new Date().toISOString();
          // Space is freed first, so this also works on a full disk.
          const unusedHashes = unusedInfos.map(({ hash }) => hash);
          await objectContent.bulkDelete(unusedHashes);
          await objectInfo.bulkDelete(unusedHashes);
          await savePoints.bulkDelete(removed.map(({ id }) => id));
          await removedSavePoints.bulkPut(
            removed.map(({ id, manuscriptId, parentIds, kind, createdAt }) => ({
              id,
              manuscriptId,
              parentIds,
              kind,
              createdAt,
              removedAt,
            })),
          );
        },
      ),

    getUsage: async (manuscriptId) => {
      const all = await savePoints.toArray();
      const own = all.filter((point) => point.manuscriptId === manuscriptId);
      return {
        savePointCount: own.length,
        size: sizeOf((await infosUsedBy(own)).values(), own),
        totalSize: sizeOf(await objectInfo.toArray(), all),
      };
    },

    close: () => database.close(),
  };
};

const openStores = new Map<string, PersistentResearchHistoryStore>();

export const getResearchHistoryStore = (
  recordsDatabaseName: string,
): PersistentResearchHistoryStore => {
  const databaseName = researchHistoryDatabaseName(recordsDatabaseName);
  const store =
    openStores.get(databaseName) ?? createResearchHistoryStore(databaseName);
  openStores.set(databaseName, store);
  return store;
};

export const closeResearchHistoryForReset = (): void => {
  openStores.forEach((store) => store.close());
  openStores.clear();
};
