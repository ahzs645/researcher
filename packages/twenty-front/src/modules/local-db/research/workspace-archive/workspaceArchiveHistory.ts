import { type DataSourceRecord } from 'twenty-shared/data-source';

import { listAssetHashes } from '@/local-db/research/history/researchHistoryObjects';
import {
  belongsToPaper,
  verifySavePoint,
} from '@/local-db/research/history/researchHistorySavePoints';
import {
  type ContentHash,
  type RemovedSavePoint,
  type SavePoint,
} from '@/local-db/research/history/researchHistoryTypes';

import {
  EMPTY_INCOMING_HISTORY,
  type IncomingHistory,
} from './incomingWorkspace';
import {
  HISTORY_FOLDER,
  WorkspaceArchiveError,
  type WorkspaceArchiveManifest,
} from './workspaceArchiveFormat';
import {
  type ArchiveFileReader,
  isPlainObject,
} from './workspaceArchiveRecordFiles';

const OBJECT_PATH = /\/objects\/[0-9a-f]{2}\/([0-9a-f]{64})\.json$/;

const damagedHistory = () =>
  new WorkspaceArchiveError(
    'The history in this archive is damaged or incomplete. Nothing was imported.',
  );

const isRemovedSavePoint = (value: unknown): value is RemovedSavePoint =>
  isPlainObject(value) &&
  typeof value.id === 'string' &&
  typeof value.manuscriptId === 'string' &&
  Array.isArray(value.parentIds) &&
  typeof value.createdAt === 'string';

type SavePointUse = {
  manuscriptId: string;
  objectName: string;
  recordId: string;
};

type HistoryIndex = {
  heads: Record<string, ContentHash>;
  removedSavePoints: RemovedSavePoint[];
  assets: Map<ContentHash, { mimeType: string; file: string }>;
};

const parseIndex = (text: string, reader: ArchiveFileReader): HistoryIndex => {
  let index: unknown;
  try {
    index = JSON.parse(text);
  } catch {
    throw damagedHistory();
  }
  if (
    !isPlainObject(index) ||
    !isPlainObject(index.heads) ||
    !isPlainObject(index.assets) ||
    !Array.isArray(index.removedSavePoints) ||
    !index.removedSavePoints.every(isRemovedSavePoint)
  ) {
    throw damagedHistory();
  }
  return {
    heads: index.heads as Record<string, ContentHash>,
    removedSavePoints: index.removedSavePoints,
    assets: new Map(
      Object.entries(index.assets).map(([hash, asset]) => {
        if (
          !isPlainObject(asset) ||
          typeof asset.mimeType !== 'string' ||
          typeof asset.file !== 'string' ||
          reader.sha256Of(asset.file) !== hash
        ) {
          throw damagedHistory();
        }
        return [hash, { mimeType: asset.mimeType, file: asset.file }];
      }),
    ),
  };
};

// Every link has to lead somewhere, so the store will take each save point.
const verifyLinks = (
  savePoints: SavePoint[],
  { heads, removedSavePoints }: HistoryIndex,
  recordPaths: Map<ContentHash, string>,
) => {
  const known = new Map<ContentHash, string>(
    removedSavePoints.map(({ id, manuscriptId }) => [id, manuscriptId]),
  );
  for (const savePoint of savePoints) {
    const hasEveryLink =
      savePoint.parentIds.every(
        (parentId) => known.get(parentId) === savePoint.manuscriptId,
      ) &&
      Object.values(savePoint.records).every((hashesById) =>
        Object.values(hashesById).every((hash) => recordPaths.has(hash)),
      );
    if (!hasEveryLink) throw damagedHistory();
    known.set(savePoint.id, savePoint.manuscriptId);
  }
  const kept = new Map(
    savePoints.map(({ id, manuscriptId }) => [id, manuscriptId]),
  );
  for (const [manuscriptId, head] of Object.entries(heads)) {
    if (kept.get(head) !== manuscriptId) throw damagedHistory();
  }
};

export const readArchiveHistory = async ({
  manifest,
  reader,
  readFile,
}: {
  manifest: Pick<WorkspaceArchiveManifest, 'files'>;
  reader: ArchiveFileReader;
  readFile: (path: string) => Promise<Uint8Array>;
}): Promise<IncomingHistory> => {
  const indexPath = `${HISTORY_FOLDER}/history.json`;
  if (manifest.files[indexPath] === undefined) return EMPTY_INCOMING_HISTORY;
  const index = parseIndex(await reader.readText(indexPath), reader);

  const recordPaths = new Map<ContentHash, string>();
  const savePoints: SavePoint[] = [];
  for (const path of Object.keys(manifest.files)) {
    if (!path.startsWith(`${HISTORY_FOLDER}/`)) continue;
    const hash = OBJECT_PATH.exec(path)?.[1];
    if (hash !== undefined) {
      // The name is the fingerprint, and the file was checked against it.
      if (reader.sha256Of(path) !== hash) throw damagedHistory();
      recordPaths.set(hash, path);
    } else if (path.startsWith(`${HISTORY_FOLDER}/save-points/`)) {
      try {
        const savePoint = JSON.parse(await reader.readText(path)) as SavePoint;
        await verifySavePoint(savePoint);
        savePoints.push(savePoint);
      } catch {
        throw damagedHistory();
      }
    }
  }
  // A save point is always later than the ones it was made from.
  savePoints.sort(
    (first, second) =>
      Date.parse(first.createdAt) - Date.parse(second.createdAt),
  );
  verifyLinks(savePoints, index, recordPaths);
  // The store refuses a record filed under another paper. Finding it here
  // means nothing was written yet.
  const uses = new Map<ContentHash, SavePointUse[]>();
  for (const { manuscriptId, records } of savePoints) {
    for (const [objectName, hashesById] of Object.entries(records)) {
      for (const [recordId, hash] of Object.entries(hashesById)) {
        const usesOfHash = uses.get(hash) ?? [];
        uses.set(hash, usesOfHash);
        usesOfHash.push({ manuscriptId, objectName, recordId });
      }
    }
  }
  for (const [recordHash, path] of recordPaths) {
    const json = await reader.readText(path);
    let record: DataSourceRecord;
    try {
      record = JSON.parse(json) as DataSourceRecord;
    } catch {
      throw damagedHistory();
    }
    const isUsedProperly = (uses.get(recordHash) ?? []).every(
      ({ manuscriptId, objectName, recordId }) =>
        record.id === recordId &&
        belongsToPaper(objectName, record, manuscriptId),
    );
    if (
      !isUsedProperly ||
      listAssetHashes(json).some((hash) => !index.assets.has(hash))
    ) {
      throw damagedHistory();
    }
  }

  return {
    heads: index.heads,
    savePoints,
    removedSavePoints: index.removedSavePoints,
    objectHashes: [...recordPaths.keys(), ...index.assets.keys()],
    getObject: async (hash) => {
      const recordPath = recordPaths.get(hash);
      if (recordPath !== undefined) {
        return {
          kind: 'RECORD',
          hash,
          json: await reader.readText(recordPath),
        };
      }
      const asset = index.assets.get(hash);
      if (asset === undefined) throw damagedHistory();
      return {
        kind: 'ASSET',
        hash,
        mimeType: asset.mimeType,
        bytes: await readFile(asset.file),
      };
    },
  };
};
