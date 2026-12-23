import { Zip, ZipDeflate, ZipPassThrough } from 'fflate';

import {
  WORKSPACE_ARCHIVE_LIMITS,
  WorkspaceArchiveError,
} from './workspaceArchiveFormat';

export type WorkspaceZipWriter = {
  add: (path: string, bytes: Uint8Array) => void;
  finish: () => Blob;
};

// Already compressed, so deflating them only costs time.
const STORED_ENDINGS = /\.(?:png|jpe?g|gif|webp)$/;

const BLOB_PART_BYTES = 16_000_000;

// ZIP times have no zone. A fixed one keeps two exports of one workspace equal.
const FIXED_TIME = new Date(1980, 0, 1);

// Files go in one at a time and are handed to a Blob as they accumulate, which
// a browser may keep on disk, so memory holds one image and not all of them.
export const createWorkspaceZipWriter = (): WorkspaceZipWriter => {
  const parts: Blob[] = [];
  let chunks: Uint8Array<ArrayBuffer>[] = [];
  let chunkBytes = 0;
  let failure: Error | null = null;
  let fileCount = 0;

  const flush = () => {
    if (chunks.length === 0) return;
    parts.push(new Blob(chunks));
    chunks = [];
    chunkBytes = 0;
  };
  const archive = new Zip((error, data) => {
    if (error !== null) {
      failure = error;
      return;
    }
    chunks.push(data as Uint8Array<ArrayBuffer>);
    chunkBytes += data.length;
    if (chunkBytes >= BLOB_PART_BYTES) flush();
  });

  const assertHealthy = () => {
    if (failure !== null) {
      throw new WorkspaceArchiveError(
        `The archive could not be written: ${(failure as Error).message}`,
      );
    }
  };

  return {
    add: (path, bytes) => {
      fileCount += 1;
      if (fileCount > WORKSPACE_ARCHIVE_LIMITS.files) {
        throw new WorkspaceArchiveError(
          'This workspace has more save points than one ZIP can hold. Remove older automatic save points in History, then export again.',
        );
      }
      const file = STORED_ENDINGS.test(path)
        ? new ZipPassThrough(path)
        : new ZipDeflate(path, { level: 6 });
      file.mtime = FIXED_TIME;
      archive.add(file);
      file.push(bytes, true);
      assertHealthy();
    },
    finish: () => {
      archive.end();
      assertHealthy();
      flush();
      return new Blob(parts, { type: 'application/zip' });
    },
  };
};
