import { canonicalJson } from '@/local-db/research/history/researchHistoryHash';
import {
  listAssetHashes,
  verifyStoredObject,
} from '@/local-db/research/history/researchHistoryObjects';
import {
  type ContentHash,
  type RemovedSavePoint,
  type ResearchHistoryStore,
  type SavePoint,
} from '@/local-db/research/history/researchHistoryTypes';

import { compareText, sortedByKey } from './archiveOrder';
import {
  HISTORY_FOLDER,
  type WorkspaceArchiveManifest,
} from './workspaceArchiveFormat';
import {
  archiveImageEnding,
  encodeArchiveText,
} from './workspaceArchiveRecordFiles';

export type ArchiveHistorySource = Pick<
  ResearchHistoryStore,
  | 'getObject'
  | 'listSavePoints'
  | 'listRemovedSavePoints'
  | 'listManuscriptIds'
  | 'getHead'
>;

// Writes save points, and every version they name, into the history folder.
export const writeArchiveHistory = async ({
  history,
  manuscriptIds,
  write,
  writeJson,
  pathByHash,
}: {
  history: ArchiveHistorySource;
  manuscriptIds: string[];
  write: (path: string, bytes: Uint8Array) => Promise<void>;
  writeJson: (path: string, value: unknown) => Promise<void>;
  // Where each file already in the ZIP is, by its fingerprint.
  pathByHash: ReadonlyMap<ContentHash, string>;
}): Promise<WorkspaceArchiveManifest['history']> => {
  const heads: Record<string, ContentHash> = {};
  const removed: RemovedSavePoint[] = [];
  // Each part's links to images, or null when the part is lost or damaged.
  const assetHashesByRecord = new Map<ContentHash, ContentHash[] | null>();
  const usableAssets = new Map<ContentHash, boolean>();
  let savePointCount = 0;
  let unreadableSavePoints = 0;

  const readUsable = async (hash: ContentHash) => {
    const storedObject = await history.getObject(hash);
    if (storedObject === undefined) return undefined;
    try {
      await verifyStoredObject(storedObject);
      return storedObject;
    } catch {
      return undefined;
    }
  };
  const isUsableRecord = async (hash: ContentHash): Promise<boolean> => {
    let assetHashes = assetHashesByRecord.get(hash);
    if (assetHashes === undefined) {
      const storedObject = await readUsable(hash);
      assetHashes =
        storedObject?.kind === 'RECORD'
          ? listAssetHashes(storedObject.json)
          : null;
      for (const assetHash of assetHashes ?? []) {
        if (usableAssets.has(assetHash)) continue;
        usableAssets.set(
          assetHash,
          (await readUsable(assetHash))?.kind === 'ASSET',
        );
      }
      assetHashesByRecord.set(hash, assetHashes);
    }
    return (
      assetHashes !== null &&
      assetHashes.every((assetHash) => usableAssets.get(assetHash) === true)
    );
  };

  const recordHashes = new Set<ContentHash>();
  for (const manuscriptId of [...manuscriptIds].sort(compareText)) {
    removed.push(...(await history.listRemovedSavePoints(manuscriptId)));
    const head = await history.getHead(manuscriptId);
    const savePoints: SavePoint[] = await history.listSavePoints(manuscriptId);
    for (const savePoint of savePoints) {
      const hashes = Object.values(savePoint.records).flatMap((hashesById) =>
        Object.values(hashesById),
      );
      let isUsable = true;
      for (const hash of hashes) {
        if (!(await isUsableRecord(hash))) isUsable = false;
      }
      if (!isUsable) {
        // One damaged version must not stand in the way of a backup. Its place
        // in the history is kept, as for a save point that was removed.
        unreadableSavePoints += 1;
        const { id, parentIds, kind, createdAt } = savePoint;
        removed.push({
          id,
          manuscriptId,
          parentIds,
          kind,
          createdAt,
          removedAt: createdAt,
        });
        continue;
      }
      savePointCount += 1;
      if (savePoint.id === head) heads[manuscriptId] = head;
      hashes.forEach((hash) => recordHashes.add(hash));
      await writeJson(
        `${HISTORY_FOLDER}/save-points/${archiveIdFolder(manuscriptId)}/${savePoint.id}.json`,
        JSON.parse(canonicalJson(savePoint)),
      );
    }
  }

  const usedAssets = new Set<ContentHash>();
  for (const hash of [...recordHashes].sort(compareText)) {
    const storedObject = await history.getObject(hash);
    if (storedObject?.kind !== 'RECORD') continue;
    await write(
      historyObjectPath(hash, '.json'),
      encodeArchiveText(storedObject.json),
    );
    listAssetHashes(storedObject.json).forEach((assetHash) =>
      usedAssets.add(assetHash),
    );
  }
  // Images still in a paper are not written twice: their file there has the
  // same fingerprint, and `assets.json` says which file it is.
  const assets: Record<ContentHash, { mimeType: string; file: string }> = {};
  for (const hash of [...usedAssets].sort(compareText)) {
    const storedObject = await history.getObject(hash);
    if (storedObject?.kind !== 'ASSET') continue;
    let file = pathByHash.get(hash);
    if (file === undefined) {
      file = historyObjectPath(hash, archiveImageEnding(storedObject.mimeType));
      await write(file, storedObject.bytes);
    }
    assets[hash] = { mimeType: storedObject.mimeType, file };
  }

  await writeJson(`${HISTORY_FOLDER}/history.json`, {
    heads: sortedByKey(heads),
    removedSavePoints: removed.sort((first, second) =>
      compareText(first.id, second.id),
    ),
    assets,
  });
  return {
    savePoints: savePointCount,
    removedSavePoints: removed.length,
    objects: recordHashes.size + usedAssets.size,
    ...(unreadableSavePoints === 0 ? {} : { unreadableSavePoints }),
  };
};

const archiveIdFolder = (id: string): string =>
  id.toLowerCase().replace(/[^a-z0-9-]+/g, '-');

const historyObjectPath = (hash: ContentHash, ending: string): string =>
  `${HISTORY_FOLDER}/objects/${hash.slice(0, 2)}/${hash}${ending}`;
