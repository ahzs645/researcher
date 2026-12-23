import { inflateSync } from 'fflate';

import {
  WORKSPACE_ARCHIVE_LIMITS,
  WorkspaceArchiveError,
} from './workspaceArchiveFormat';
import { isSafeArchivePath } from './workspaceArchivePaths';

// Reads one file at a time out of a ZIP, so an archive full of images never
// has to sit in memory unpacked. Everything the ZIP claims about itself is
// checked before any of it is believed.

export type ByteSource = {
  size: number;
  read: (offset: number, length: number) => Promise<Uint8Array>;
};

export const byteSourceFromBlob = (blob: Blob): ByteSource => ({
  size: blob.size,
  read: async (offset, length) =>
    new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer()),
});

export const byteSourceFromBytes = (bytes: Uint8Array): ByteSource => ({
  size: bytes.length,
  read: async (offset, length) => bytes.subarray(offset, offset + length),
});

type ZipEntry = {
  path: string;
  isCompressed: boolean;
  compressedSize: number;
  size: number;
  offset: number;
};

export type WorkspaceZip = {
  paths: string[];
  sizeOf: (path: string) => number | undefined;
  read: (path: string) => Promise<Uint8Array>;
};

const END_RECORD_SIGNATURE = 0x06054b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const END_RECORD_SIZE = 22;
const CENTRAL_HEADER_SIZE = 46;
const LOCAL_HEADER_SIZE = 30;
const MAXIMUM_COMMENT_SIZE = 0xffff;
const SYMBOLIC_LINK_MODE = 0o120000;
const FILE_TYPE_MASK = 0o170000;

const damaged = () =>
  new WorkspaceArchiveError(
    'This file is damaged or is not a ZIP. Nothing was imported.',
  );

const viewOf = (bytes: Uint8Array): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const readCentralDirectory = async (source: ByteSource) => {
  const tailSize = Math.min(
    source.size,
    END_RECORD_SIZE + MAXIMUM_COMMENT_SIZE,
  );
  if (tailSize < END_RECORD_SIZE) throw damaged();
  const tail = await source.read(source.size - tailSize, tailSize);
  const view = viewOf(tail);
  for (let offset = tailSize - END_RECORD_SIZE; offset >= 0; offset -= 1) {
    if (
      view.getUint32(offset, true) !== END_RECORD_SIGNATURE ||
      offset + END_RECORD_SIZE + view.getUint16(offset + 20, true) !== tailSize
    ) {
      continue;
    }
    const entryCount = view.getUint16(offset + 10, true);
    const directorySize = view.getUint32(offset + 12, true);
    const directoryOffset = view.getUint32(offset + 16, true);
    if (entryCount === 0xffff || directoryOffset === 0xffffffff) {
      throw new WorkspaceArchiveError(
        'This ZIP is too large to read here. Nothing was imported.',
      );
    }
    if (directoryOffset + directorySize > source.size - tailSize + offset) {
      throw damaged();
    }
    return {
      entryCount,
      directory: await source.read(directoryOffset, directorySize),
    };
  }
  throw damaged();
};

const parseEntries = (directory: Uint8Array, entryCount: number) => {
  const view = viewOf(directory);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const entries = new Map<string, ZipEntry>();
  const comparablePaths = new Set<string>();
  let position = 0;
  let unpackedBytes = 0;
  for (let index = 0; index < entryCount; index += 1) {
    if (
      position + CENTRAL_HEADER_SIZE > directory.length ||
      view.getUint32(position, true) !== CENTRAL_HEADER_SIGNATURE
    ) {
      throw damaged();
    }
    const flags = view.getUint16(position + 8, true);
    const method = view.getUint16(position + 10, true);
    const compressedSize = view.getUint32(position + 20, true);
    const size = view.getUint32(position + 24, true);
    const nameLength = view.getUint16(position + 28, true);
    const extraLength = view.getUint16(position + 30, true);
    const commentLength = view.getUint16(position + 32, true);
    const mode = view.getUint32(position + 38, true) >>> 16;
    const offset = view.getUint32(position + 42, true);
    let path: string;
    try {
      path = decoder.decode(
        directory.subarray(
          position + CENTRAL_HEADER_SIZE,
          position + CENTRAL_HEADER_SIZE + nameLength,
        ),
      );
    } catch {
      throw damaged();
    }
    position += CENTRAL_HEADER_SIZE + nameLength + extraLength + commentLength;

    if (
      !isSafeArchivePath(path) ||
      (mode & FILE_TYPE_MASK) === SYMBOLIC_LINK_MODE
    ) {
      throw new WorkspaceArchiveError(
        'This ZIP contains a file name that points outside its own folder, so it was refused. Nothing was imported.',
      );
    }
    if (path.endsWith('/')) continue;
    if ((flags & 1) !== 0) {
      throw new WorkspaceArchiveError(
        'This ZIP is protected with a password. Unpack it and make a plain ZIP. Nothing was imported.',
      );
    }
    if (method !== 0 && method !== 8) throw damaged();
    // Two names that one computer keeps apart and another does not.
    const comparablePath = path.normalize('NFC').toLowerCase();
    if (comparablePaths.has(comparablePath)) throw damaged();
    comparablePaths.add(comparablePath);

    unpackedBytes += size;
    if (
      size > WORKSPACE_ARCHIVE_LIMITS.fileBytes ||
      unpackedBytes > WORKSPACE_ARCHIVE_LIMITS.unpackedBytes ||
      entries.size >= WORKSPACE_ARCHIVE_LIMITS.files
    ) {
      throw new WorkspaceArchiveError(
        'This ZIP unpacks to more than Researcher accepts, so it was refused. Nothing was imported.',
      );
    }
    entries.set(path, {
      path,
      isCompressed: method === 8,
      compressedSize,
      size,
      offset,
    });
  }
  return entries;
};

const readEntry = async (
  source: ByteSource,
  entry: ZipEntry,
): Promise<Uint8Array> => {
  const header = await source.read(entry.offset, LOCAL_HEADER_SIZE);
  if (
    header.length < LOCAL_HEADER_SIZE ||
    viewOf(header).getUint32(0, true) !== LOCAL_HEADER_SIGNATURE
  ) {
    throw damaged();
  }
  const dataOffset =
    entry.offset +
    LOCAL_HEADER_SIZE +
    viewOf(header).getUint16(26, true) +
    viewOf(header).getUint16(28, true);
  const data = await source.read(dataOffset, entry.compressedSize);
  if (data.length !== entry.compressedSize) throw damaged();
  if (!entry.isCompressed) {
    if (data.length !== entry.size) throw damaged();
    return data;
  }
  try {
    // A fixed output buffer: a file that claims to be small cannot grow.
    return inflateSync(data, { out: new Uint8Array(entry.size) });
  } catch {
    throw damaged();
  }
};

export const openWorkspaceZip = async (
  source: ByteSource,
): Promise<WorkspaceZip> => {
  if (source.size > WORKSPACE_ARCHIVE_LIMITS.archiveBytes) {
    throw new WorkspaceArchiveError(
      'This ZIP is larger than Researcher accepts. Nothing was imported.',
    );
  }
  const { directory, entryCount } = await readCentralDirectory(source);
  const entries = parseEntries(directory, entryCount);
  return {
    paths: [...entries.keys()],
    sizeOf: (path) => entries.get(path)?.size,
    read: async (path) => {
      const entry = entries.get(path);
      if (entry === undefined) throw damaged();
      return readEntry(source, entry);
    },
  };
};
