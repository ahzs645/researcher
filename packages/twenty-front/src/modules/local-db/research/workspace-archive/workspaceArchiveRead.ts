import {
  canonicalJson,
  hashBytes,
  hashText,
} from '@/local-db/research/history/researchHistoryHash';
import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';

import {
  type IncomingRecords,
  type IncomingWorkspace,
} from './incomingWorkspace';
import {
  HISTORY_FOLDER,
  PAPERS_FOLDER,
  RECORD_DETAILS_FILENAME,
  WORKSPACE_ARCHIVE_FORMAT,
  WORKSPACE_ARCHIVE_MANIFEST_PATH,
  WORKSPACE_ARCHIVE_VERSION,
  WORKSPACE_FOLDER,
  WorkspaceArchiveError,
  type WorkspaceArchiveManifest,
} from './workspaceArchiveFormat';
import { readArchiveHistory } from './workspaceArchiveHistory';
import { WORKSPACE_ARCHIVE_OBJECTS } from './workspaceArchiveObjects';
import { isSafeArchivePath } from './workspaceArchivePaths';
import {
  type ArchiveFileReader,
  decodeArchiveRecord,
  decodeArchiveText,
  isPlainObject,
} from './workspaceArchiveRecordFiles';
import { isPaperZip } from './paperZipRead';
import { parseRecordVersions } from './workspaceRecordVersions';
import {
  type ByteSource,
  openWorkspaceZip,
  type WorkspaceZip,
} from './workspaceZipReader';

export type ArchiveProgress = (done: number, total: number) => void;

const NOTHING_IMPORTED = 'Nothing was imported.';

const parseJson = (text: string, path: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    throw new WorkspaceArchiveError(
      `${path} is not valid JSON, so this archive is damaged. ${NOTHING_IMPORTED}`,
    );
  }
};

// The manifest sits at the top, or one folder down when someone zipped the
// unpacked folder or downloaded a Git repository as a ZIP.
export const findArchiveRoot = (zip: WorkspaceZip): string | null => {
  if (zip.paths.includes(WORKSPACE_ARCHIVE_MANIFEST_PATH)) return '';
  const candidates = zip.paths.filter(
    (path) =>
      path.endsWith(`/${WORKSPACE_ARCHIVE_MANIFEST_PATH}`) &&
      path.split('/').length === 2,
  );
  return candidates.length === 1
    ? candidates[0].slice(0, -WORKSPACE_ARCHIVE_MANIFEST_PATH.length)
    : null;
};

const isFileList = (
  value: unknown,
): value is WorkspaceArchiveManifest['files'] =>
  isPlainObject(value) &&
  Object.values(value).every(
    (file) =>
      isPlainObject(file) &&
      typeof file.sha256 === 'string' &&
      typeof file.bytes === 'number',
  );

export const parseWorkspaceManifest = async (
  bytes: Uint8Array,
): Promise<WorkspaceArchiveManifest> => {
  const manifest = parseJson(
    decodeArchiveText(bytes, WORKSPACE_ARCHIVE_MANIFEST_PATH),
    WORKSPACE_ARCHIVE_MANIFEST_PATH,
  );
  if (
    !isPlainObject(manifest) ||
    manifest.format !== WORKSPACE_ARCHIVE_FORMAT
  ) {
    throw new WorkspaceArchiveError(
      `This ZIP is not a Researcher workspace. ${NOTHING_IMPORTED}`,
    );
  }
  if (
    typeof manifest.schemaVersion === 'number' &&
    manifest.schemaVersion > WORKSPACE_ARCHIVE_VERSION
  ) {
    throw new WorkspaceArchiveError(
      `This workspace was exported by a newer version of Researcher. Reload this page to get the newest version, then import it again. ${NOTHING_IMPORTED}`,
    );
  }
  const { checksum, ...content } = manifest;
  if (
    manifest.schemaVersion !== WORKSPACE_ARCHIVE_VERSION ||
    !isFileList(manifest.files) ||
    !Array.isArray(manifest.papers) ||
    (await hashText(canonicalJson(content))) !== checksum
  ) {
    throw new WorkspaceArchiveError(
      `The list of files in this archive was changed or damaged. ${NOTHING_IMPORTED}`,
    );
  }
  return manifest as WorkspaceArchiveManifest;
};

const verifyFiles = async (
  zip: WorkspaceZip,
  root: string,
  manifest: WorkspaceArchiveManifest,
  onProgress?: ArchiveProgress,
): Promise<void> => {
  const files = Object.entries(manifest.files);
  let done = 0;
  for (const [path, expected] of files) {
    const size = isSafeArchivePath(path)
      ? zip.sizeOf(`${root}${path}`)
      : undefined;
    if (size === undefined) {
      throw new WorkspaceArchiveError(
        `${path} is missing from this archive. ${NOTHING_IMPORTED}`,
      );
    }
    if (
      size !== expected.bytes ||
      (await hashBytes(await zip.read(`${root}${path}`))) !== expected.sha256
    ) {
      throw new WorkspaceArchiveError(
        `${path} was changed after this archive was made, or is damaged. ${NOTHING_IMPORTED}`,
      );
    }
    done += 1;
    onProgress?.(done, files.length);
  }
};

const isCollectionPath = (path: string): boolean => {
  const parts = path.split('/');
  return (
    path.endsWith('.json') &&
    parts[parts.length - 1] !== RECORD_DETAILS_FILENAME &&
    ((parts[0] === WORKSPACE_FOLDER && parts.length === 2) ||
      (parts[0] === PAPERS_FOLDER && parts.length === 3))
  );
};

const readRecords = async (
  reader: ArchiveFileReader,
  manifest: WorkspaceArchiveManifest,
  assetPaths: Map<ContentHash, string>,
): Promise<IncomingRecords> => {
  const records: IncomingRecords = new Map();
  const detailsByFolder = new Map<string, unknown>();
  for (const path of Object.keys(manifest.files).filter(isCollectionPath)) {
    const folder = path.slice(0, path.lastIndexOf('/'));
    const collection = parseJson(await reader.readText(path), path);
    if (
      !isPlainObject(collection) ||
      typeof collection.object !== 'string' ||
      !WORKSPACE_ARCHIVE_OBJECTS.includes(collection.object) ||
      !Array.isArray(collection.records)
    ) {
      throw new WorkspaceArchiveError(
        `${path} holds something this version of Researcher does not know. ${NOTHING_IMPORTED}`,
      );
    }
    if (!detailsByFolder.has(folder)) {
      const detailsPath = `${folder}/${RECORD_DETAILS_FILENAME}`;
      detailsByFolder.set(
        folder,
        manifest.files[detailsPath] === undefined
          ? {}
          : parseJson(await reader.readText(detailsPath), detailsPath),
      );
    }
    const folderDetails = detailsByFolder.get(folder);
    const objectDetails = isPlainObject(folderDetails)
      ? folderDetails[collection.object]
      : undefined;
    const recordsById = records.get(collection.object) ?? new Map();
    records.set(collection.object, recordsById);
    for (const entry of collection.records as unknown[]) {
      const entryId = isPlainObject(entry) ? entry.id : undefined;
      const { assetPaths: ownAssetPaths, ...record } =
        await decodeArchiveRecord({
          entry,
          details:
            isPlainObject(objectDetails) && typeof entryId === 'string'
              ? objectDetails[entryId]
              : undefined,
          folder,
          reader,
        });
      if (recordsById.has(record.storedForm.id)) {
        throw new WorkspaceArchiveError(
          `${path} holds one record twice. ${NOTHING_IMPORTED}`,
        );
      }
      ownAssetPaths.forEach((assetPath, hash) =>
        assetPaths.set(hash, assetPath),
      );
      recordsById.set(record.storedForm.id, record);
    }
  }
  return records;
};

export const readWorkspaceArchive = async (
  source: ByteSource,
  onProgress?: ArchiveProgress,
): Promise<IncomingWorkspace> =>
  readWorkspaceFiles(await openWorkspaceZip(source), onProgress);

// Reads and checks the whole archive before anything is written anywhere. The
// files may come from a ZIP or straight from a folder.
export const readWorkspaceFiles = async (
  zip: WorkspaceZip,
  onProgress?: ArchiveProgress,
): Promise<IncomingWorkspace> => {
  const root = findArchiveRoot(zip);
  if (root === null) {
    if (isPaperZip(zip)) {
      throw new WorkspaceArchiveError(
        `This ZIP holds one paper, not a workspace. Open it with “Import as new manuscript…” on the Manuscripts page. ${NOTHING_IMPORTED}`,
      );
    }
    throw new WorkspaceArchiveError(
      `This ZIP is not a Researcher workspace. ${NOTHING_IMPORTED}`,
    );
  }
  const manifest = await parseWorkspaceManifest(
    await zip.read(`${root}${WORKSPACE_ARCHIVE_MANIFEST_PATH}`),
  );
  await verifyFiles(zip, root, manifest, onProgress);

  const sha256Of = (path: string): ContentHash => {
    if (!Object.hasOwn(manifest.files, path)) {
      throw new WorkspaceArchiveError(
        `${path} is missing from this archive. ${NOTHING_IMPORTED}`,
      );
    }
    return manifest.files[path].sha256;
  };
  const readFile = async (path: string): Promise<Uint8Array> => {
    sha256Of(path);
    return zip.read(`${root}${path}`);
  };
  const reader: ArchiveFileReader = {
    sha256Of,
    readText: async (path) => decodeArchiveText(await readFile(path), path),
  };

  const assetPaths = new Map<ContentHash, string>();
  const records = await readRecords(reader, manifest, assetPaths);
  const versionsPath = `${HISTORY_FOLDER}/record-versions.json`;
  return {
    scope: 'WORKSPACE',
    title: 'Workspace',
    lastChangedAt: manifest.lastChangedAt,
    workspaceMode: manifest.workspaceMode,
    records,
    history: await readArchiveHistory({ manifest, reader, readFile }),
    recordVersions:
      manifest.files[versionsPath] === undefined
        ? {}
        : parseRecordVersions(
            parseJson(await reader.readText(versionsPath), versionsPath),
          ),
    readAsset: async (hash) => {
      const path = assetPaths.get(hash);
      if (path === undefined) {
        throw new WorkspaceArchiveError(
          `An image is missing from this archive. ${NOTHING_IMPORTED}`,
        );
      }
      return readFile(path);
    },
  };
};
