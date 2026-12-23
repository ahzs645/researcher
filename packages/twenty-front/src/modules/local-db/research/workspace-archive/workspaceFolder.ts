import { hashBytes } from '@/local-db/research/history/researchHistoryHash';
import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';

import { type ArchiveFileSink } from './workspaceArchiveBuild';
import {
  HISTORY_FOLDER,
  WORKSPACE_ARCHIVE_MANIFEST_PATH,
  WorkspaceArchiveError,
  type WorkspaceArchiveManifest,
} from './workspaceArchiveFormat';
import { isSafeArchivePath } from './workspaceArchivePaths';
import { parseWorkspaceManifest } from './workspaceArchiveRead';
import { type WorkspaceZip } from './workspaceZipReader';

// Keeps a folder, such as a Git checkout, equal to the workspace. The list of
// files the app wrote last time decides what it may touch: nothing else in the
// folder is ever changed or deleted.

// Used inside a folder that already holds other things.
const OWN_FOLDER = 'researcher-workspace';

type DirectoryEntries = {
  keys: () => AsyncIterableIterator<string>;
};

const isNotFound = (error: unknown): boolean =>
  error instanceof DOMException &&
  (error.name === 'NotFoundError' || error.name === 'TypeMismatchError');

const unlessMissing = async <TValue>(
  operation: () => Promise<TValue>,
): Promise<TValue | undefined> => {
  try {
    return await operation();
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
};

const openParent = async (
  directory: FileSystemDirectoryHandle,
  path: string,
  create: boolean,
): Promise<{ parent: FileSystemDirectoryHandle; name: string }> => {
  if (!isSafeArchivePath(path)) {
    throw new WorkspaceArchiveError(`${path} is not a safe file name.`);
  }
  const parts = path.split('/');
  const name = parts.pop() as string;
  let parent = directory;
  for (const part of parts) {
    parent = await parent.getDirectoryHandle(part, { create });
  }
  return { parent, name };
};

const readFile = (
  directory: FileSystemDirectoryHandle,
  path: string,
): Promise<File | undefined> =>
  unlessMissing(async () => {
    const { parent, name } = await openParent(directory, path, false);
    return (await parent.getFileHandle(name)).getFile();
  });

const bytesOf = async (file: Blob): Promise<Uint8Array> =>
  new Uint8Array(await file.arrayBuffer());

const writeFile = async (
  directory: FileSystemDirectoryHandle,
  path: string,
  bytes: Uint8Array,
): Promise<void> => {
  const { parent, name } = await openParent(directory, path, true);
  const writable = await (
    await parent.getFileHandle(name, { create: true })
  ).createWritable();
  await writable.write(bytes as Uint8Array<ArrayBuffer>);
  await writable.close();
};

// Named after their content, so one that is there does not need reading.
const isNamedByContent = (path: string): boolean =>
  path.startsWith(`${HISTORY_FOLDER}/objects/`);

const holdsManifest = async (directory: FileSystemDirectoryHandle) =>
  (await readFile(directory, WORKSPACE_ARCHIVE_MANIFEST_PATH)) !== undefined;

const isEmptyFor = async (
  directory: FileSystemDirectoryHandle,
): Promise<boolean> => {
  for await (const name of (directory as unknown as DirectoryEntries).keys()) {
    // A new Git repository has nothing but its own hidden files.
    if (!name.startsWith('.') || name === '.gitattributes') return false;
  }
  return true;
};

export type WorkspaceFolder = {
  directory: FileSystemDirectoryHandle;
  // For the author, `thesis` or `thesis/researcher-workspace`.
  label: string;
};

// Where the workspace goes when the author picks a folder.
export const findWorkspaceFolder = async (
  chosen: FileSystemDirectoryHandle,
): Promise<WorkspaceFolder> => {
  if ((await holdsManifest(chosen)) || (await isEmptyFor(chosen))) {
    return { directory: chosen, label: chosen.name };
  }
  const directory = await chosen.getDirectoryHandle(OWN_FOLDER, {
    create: true,
  });
  if (!(await holdsManifest(directory)) && !(await isEmptyFor(directory))) {
    throw new WorkspaceArchiveError(
      `“${chosen.name}/${OWN_FOLDER}” already holds other files. Nothing was saved. Choose an empty folder.`,
    );
  }
  return { directory, label: `${chosen.name}/${OWN_FOLDER}` };
};

export type WorkspaceFolderCheck = {
  manifest?: WorkspaceArchiveManifest;
  // The folder holds a version this browser neither wrote nor read, such as
  // one pulled from another computer.
  isUnknownVersion: boolean;
  // Files the app wrote that were edited since by something else.
  editedPaths: string[];
};

export const checkWorkspaceFolder = async (
  { directory, label }: WorkspaceFolder,
  knownChecksum: ContentHash | undefined,
): Promise<WorkspaceFolderCheck> => {
  const manifestFile = await readFile(
    directory,
    WORKSPACE_ARCHIVE_MANIFEST_PATH,
  );
  if (manifestFile === undefined) {
    return { isUnknownVersion: false, editedPaths: [] };
  }
  let manifest: WorkspaceArchiveManifest;
  try {
    manifest = await parseWorkspaceManifest(await bytesOf(manifestFile));
  } catch {
    throw new WorkspaceArchiveError(
      `${WORKSPACE_ARCHIVE_MANIFEST_PATH} in “${label}” was changed outside the app, for example by a Git merge, or comes from a newer version of Researcher. Nothing was saved. Put back a version the app wrote, or choose another folder.`,
    );
  }
  const editedPaths: string[] = [];
  for (const [path, { sha256, bytes }] of Object.entries(manifest.files)) {
    const file = isSafeArchivePath(path)
      ? await readFile(directory, path)
      : undefined;
    if (file === undefined) continue;
    const isEdited = isNamedByContent(path)
      ? file.size !== bytes
      : (await hashBytes(await bytesOf(file))) !== sha256;
    if (isEdited) editedPaths.push(path);
  }
  return {
    manifest,
    isUnknownVersion: manifest.checksum !== knownChecksum,
    editedPaths,
  };
};

export type WorkspaceFolderWriter = {
  sink: ArchiveFileSink;
  // Removes what the previous version had and this one does not.
  finish: (manifest: WorkspaceArchiveManifest) => Promise<void>;
};

export const createWorkspaceFolderWriter = (
  { directory }: WorkspaceFolder,
  { manifest: previous, editedPaths }: WorkspaceFolderCheck,
): WorkspaceFolderWriter => ({
  sink: async (path, bytes) => {
    const file = await readFile(directory, path);
    // Left alone when equal, so Git and backup tools see only real changes.
    if (
      file !== undefined &&
      file.size === bytes.length &&
      (isNamedByContent(path) ||
        (await hashBytes(await bytesOf(file))) === (await hashBytes(bytes)))
    ) {
      return;
    }
    await writeFile(directory, path, bytes);
  },
  finish: async (manifest) => {
    const edited = new Set(editedPaths);
    for (const path of Object.keys(previous?.files ?? {})) {
      if (
        Object.hasOwn(manifest.files, path) ||
        edited.has(path) ||
        !isSafeArchivePath(path)
      ) {
        continue;
      }
      await unlessMissing(async () => {
        const { parent, name } = await openParent(directory, path, false);
        await parent.removeEntry(name);
      });
      await removeEmptyFolders(directory, path);
    }
  },
});

// A folder with anything left in it refuses to be removed, and stays.
const removeEmptyFolders = async (
  directory: FileSystemDirectoryHandle,
  path: string,
): Promise<void> => {
  const parts = path.split('/').slice(0, -1);
  while (parts.length > 0) {
    try {
      const { parent, name } = await openParent(
        directory,
        parts.join('/'),
        false,
      );
      await parent.removeEntry(name);
    } catch {
      return;
    }
    parts.pop();
  }
};

// The folder seen as an archive, to import from it. Only listed files are
// looked at, whatever else the folder holds.
export const openWorkspaceFolder = async ({
  directory,
  label,
}: WorkspaceFolder): Promise<WorkspaceZip> => {
  const manifestFile = await readFile(
    directory,
    WORKSPACE_ARCHIVE_MANIFEST_PATH,
  );
  if (manifestFile === undefined) {
    throw new WorkspaceArchiveError(
      `“${label}” does not hold a Researcher workspace. Nothing was imported.`,
    );
  }
  const manifest = await parseWorkspaceManifest(await bytesOf(manifestFile));
  const sizes = new Map([[WORKSPACE_ARCHIVE_MANIFEST_PATH, manifestFile.size]]);
  for (const path of Object.keys(manifest.files)) {
    const file = isSafeArchivePath(path)
      ? await readFile(directory, path)
      : undefined;
    if (file !== undefined) sizes.set(path, file.size);
  }
  return {
    paths: [...sizes.keys()],
    sizeOf: (path) => sizes.get(path),
    read: async (path) => {
      const file = await readFile(directory, path);
      if (file === undefined) {
        throw new WorkspaceArchiveError(
          `${path} is missing from this folder. Nothing was imported.`,
        );
      }
      return bytesOf(file);
    },
  };
};
