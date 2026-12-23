import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  canonicalJson,
  hashBytes,
  hashText,
} from '@/local-db/research/history/researchHistoryHash';
import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';

import { compareText, sortedByKey } from './archiveOrder';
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
  type ArchiveHistorySource,
  writeArchiveHistory,
} from './workspaceArchiveHistoryWriter';
import {
  archiveCollectionName,
  PAPER_CHILD_OBJECTS,
  WORKSPACE_ARCHIVE_OBJECTS,
} from './workspaceArchiveObjects';
import { allocateArchiveNames } from './workspaceArchivePaths';
import {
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
  history: ArchiveHistorySource;
};

export type ArchiveFileSink = (
  path: string,
  bytes: Uint8Array,
) => void | Promise<void>;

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

  const history = await writeArchiveHistory({
    history: source.history,
    manuscriptIds: await source.history.listManuscriptIds(),
    write,
    writeJson,
    pathByHash,
  });
  await writeJson(
    `${HISTORY_FOLDER}/record-versions.json`,
    source.recordVersions,
  );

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
