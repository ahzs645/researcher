import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  canonicalJson,
  hashBytes,
  hashText,
} from '@/local-db/research/history/researchHistoryHash';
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

import {
  HISTORY_FOLDER,
  PAPERS_FOLDER,
  RECORD_DETAILS_FILENAME,
  WORKSPACE_ARCHIVE_FORMAT,
  WORKSPACE_ARCHIVE_MANIFEST_PATH,
  WORKSPACE_ARCHIVE_VERSION,
  WORKSPACE_FOLDER,
  type WorkspaceArchiveManifest,
} from './workspaceArchiveFormat';
import {
  archiveCollectionName,
  PAPER_CHILD_OBJECTS,
  WORKSPACE_ARCHIVE_OBJECTS,
} from './workspaceArchiveObjects';
import { allocateArchiveNames } from './workspaceArchivePaths';
import {
  archiveImageEnding,
  type ArchiveJson,
  encodeArchiveRecord,
  encodeArchiveText,
  formatArchiveJson,
} from './workspaceArchiveRecordFiles';
import {
  WORKSPACE_ARCHIVE_ATTRIBUTES,
  WORKSPACE_ARCHIVE_README,
} from './workspaceArchiveReadme';
import { type RecordVersions } from './workspaceRecordVersions';

// Everything the archive is made from. Papers are asked for one at a time, so
// only one paper's images are in memory at once.
export type WorkspaceArchiveSource = {
  // Deleted records included.
  listRecords: (objectName: string) => Promise<DataSourceRecord[]>;
  listPaperRecords: (
    objectName: string,
    manuscriptId: string,
  ) => Promise<DataSourceRecord[]>;
  // Sections, figures and references whose paper is not in the workspace.
  listRecordsWithoutPaper: (
    objectName: string,
    manuscriptIds: Set<string>,
  ) => Promise<DataSourceRecord[]>;
  workspaceMode?: 'SOLO' | 'LAB';
  recordVersions: RecordVersions;
  history: Pick<
    ResearchHistoryStore,
    | 'getObject'
    | 'listSavePoints'
    | 'listRemovedSavePoints'
    | 'listManuscriptIds'
    | 'getHead'
  >;
};

export type ArchiveFileSink = (
  path: string,
  bytes: Uint8Array,
) => void | Promise<void>;

const compareText = (first: string, second: string): number =>
  first < second ? -1 : first > second ? 1 : 0;

const numberOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' ? value : fallback;

// Reading order where there is one, then the order of creation. New records
// land at the end, so adding one does not move the others around in Git.
const inArchiveOrder = (records: DataSourceRecord[]): DataSourceRecord[] =>
  [...records].sort(
    (first, second) =>
      numberOr(first.orderIndex, Number.MAX_SAFE_INTEGER) -
        numberOr(second.orderIndex, Number.MAX_SAFE_INTEGER) ||
      compareText(String(first.createdAt), String(second.createdAt)) ||
      compareText(first.id, second.id),
  );

const recordLabel = (objectName: string, record: DataSourceRecord): unknown =>
  objectName === 'figure' && typeof record.refKey === 'string'
    ? record.refKey
    : (record.name ?? record.title);

const sortedByKey = <TValue>(
  record: Record<string, TValue>,
): Record<string, TValue> =>
  Object.fromEntries(
    Object.entries(record).sort(([first], [second]) =>
      compareText(first, second),
    ),
  );

export const buildWorkspaceArchive = async (
  source: WorkspaceArchiveSource,
  sink: ArchiveFileSink,
): Promise<WorkspaceArchiveManifest> => {
  const files: WorkspaceArchiveManifest['files'] = {};
  const counts: WorkspaceArchiveManifest['counts'] = {};
  const pathByHash = new Map<ContentHash, string>();
  let lastChangedAt: string | undefined;

  const write = async (path: string, bytes: Uint8Array): Promise<void> => {
    const sha256 = await hashBytes(bytes);
    files[path] = { sha256, bytes: bytes.length };
    if (!pathByHash.has(sha256)) pathByHash.set(sha256, path);
    await sink(path, bytes);
  };
  const writeJson = (path: string, value: unknown) =>
    write(path, encodeArchiveText(formatArchiveJson(value)));

  const countRecord = (objectName: string, record: DataSourceRecord) => {
    const count = (counts[objectName] ??= { records: 0, deleted: 0 });
    count.records += 1;
    if (typeof record.deletedAt === 'string') count.deleted += 1;
    if (
      typeof record.updatedAt === 'string' &&
      (lastChangedAt === undefined || record.updatedAt > lastChangedAt)
    ) {
      lastChangedAt = record.updatedAt;
    }
  };

  const writeCollection = async (
    folder: string,
    objectName: string,
    records: DataSourceRecord[],
    detailsByObject: Record<string, ArchiveJson>,
  ): Promise<void> => {
    if (records.length === 0) return;
    const collectionName = archiveCollectionName(objectName);
    const names = allocateArchiveNames(
      records.map((record) => ({
        id: record.id,
        label: recordLabel(objectName, record),
      })),
      collectionName,
    );
    const entries: ArchiveJson[] = [];
    const detailsById: ArchiveJson = {};
    for (const record of inArchiveOrder(records)) {
      const encoded = await encodeArchiveRecord({
        objectName,
        record,
        folder,
        fileName: `${collectionName}/${names.get(record.id)}`,
      });
      countRecord(objectName, record);
      entries.push(encoded.entry);
      detailsById[record.id] = encoded.details;
      for (const file of encoded.files) await write(file.path, file.bytes);
    }
    detailsByObject[objectName] = sortedByKey(detailsById);
    await writeJson(`${folder}/${collectionName}.json`, {
      object: objectName,
      records: entries,
    });
  };

  await write('README.md', encodeArchiveText(WORKSPACE_ARCHIVE_README));
  await write(
    '.gitattributes',
    encodeArchiveText(WORKSPACE_ARCHIVE_ATTRIBUTES),
  );

  const manuscripts = inArchiveOrder(await source.listRecords('manuscript'));
  const folderNames = allocateArchiveNames(
    manuscripts.map(({ id, name }) => ({ id, label: name })),
    'paper',
  );
  const papers: WorkspaceArchiveManifest['papers'] = [];
  for (const manuscript of manuscripts) {
    const folder = `${PAPERS_FOLDER}/${folderNames.get(manuscript.id)}`;
    const details: Record<string, ArchiveJson> = {};
    const encoded = await encodeArchiveRecord({
      objectName: 'manuscript',
      record: manuscript,
      folder,
      fileName: 'paper',
    });
    countRecord('manuscript', manuscript);
    for (const file of encoded.files) await write(file.path, file.bytes);
    await writeJson(`${folder}/paper.json`, {
      object: 'manuscript',
      records: [encoded.entry],
    });
    details.manuscript = { [manuscript.id]: encoded.details };
    for (const objectName of PAPER_CHILD_OBJECTS) {
      await writeCollection(
        folder,
        objectName,
        await source.listPaperRecords(objectName, manuscript.id),
        details,
      );
    }
    await writeJson(
      `${folder}/${RECORD_DETAILS_FILENAME}`,
      sortedByKey(details),
    );
    papers.push({
      id: manuscript.id,
      title: typeof manuscript.name === 'string' ? manuscript.name : 'Untitled',
      folder,
      ...(typeof manuscript.deletedAt === 'string' ? { isDeleted: true } : {}),
    });
  }

  const manuscriptIds = new Set(manuscripts.map(({ id }) => id));
  const workspaceDetails: Record<string, ArchiveJson> = {};
  for (const objectName of WORKSPACE_ARCHIVE_OBJECTS) {
    if (objectName === 'manuscript') continue;
    await writeCollection(
      WORKSPACE_FOLDER,
      objectName,
      (PAPER_CHILD_OBJECTS as readonly string[]).includes(objectName)
        ? await source.listRecordsWithoutPaper(objectName, manuscriptIds)
        : await source.listRecords(objectName),
      workspaceDetails,
    );
  }
  if (Object.keys(workspaceDetails).length > 0) {
    await writeJson(
      `${WORKSPACE_FOLDER}/${RECORD_DETAILS_FILENAME}`,
      sortedByKey(workspaceDetails),
    );
  }

  const history = await writeHistory({ source, write, writeJson, pathByHash });

  const content: Omit<WorkspaceArchiveManifest, 'checksum'> = {
    format: WORKSPACE_ARCHIVE_FORMAT,
    schemaVersion: WORKSPACE_ARCHIVE_VERSION,
    ...(lastChangedAt === undefined ? {} : { lastChangedAt }),
    ...(source.workspaceMode === undefined
      ? {}
      : { workspaceMode: source.workspaceMode }),
    counts: sortedByKey(counts),
    papers,
    history,
    files: sortedByKey(files),
  };
  const manifest: WorkspaceArchiveManifest = {
    ...content,
    checksum: await hashText(canonicalJson(content)),
  };
  await sink(
    WORKSPACE_ARCHIVE_MANIFEST_PATH,
    encodeArchiveText(formatArchiveJson(manifest)),
  );
  return manifest;
};

const writeHistory = async ({
  source,
  write,
  writeJson,
  pathByHash,
}: {
  source: WorkspaceArchiveSource;
  write: (path: string, bytes: Uint8Array) => Promise<void>;
  writeJson: (path: string, value: unknown) => Promise<void>;
  pathByHash: Map<ContentHash, string>;
}): Promise<WorkspaceArchiveManifest['history']> => {
  const heads: Record<string, ContentHash> = {};
  const removed: RemovedSavePoint[] = [];
  // Each part's links to images, or null when the part is lost or damaged.
  const assetHashesByRecord = new Map<ContentHash, ContentHash[] | null>();
  const usableAssets = new Map<ContentHash, boolean>();
  let savePointCount = 0;
  let unreadableSavePoints = 0;

  const readUsable = async (hash: ContentHash) => {
    const storedObject = await source.history.getObject(hash);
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
  for (const manuscriptId of (await source.history.listManuscriptIds()).sort(
    compareText,
  )) {
    removed.push(...(await source.history.listRemovedSavePoints(manuscriptId)));
    const head = await source.history.getHead(manuscriptId);
    const savePoints: SavePoint[] =
      await source.history.listSavePoints(manuscriptId);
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
    const storedObject = await source.history.getObject(hash);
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
    const storedObject = await source.history.getObject(hash);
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
  await writeJson(
    `${HISTORY_FOLDER}/record-versions.json`,
    source.recordVersions,
  );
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
