import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';

// A whole workspace as files. The same files work unpacked in a Git checkout,
// so nothing in them says when they were written: exporting a workspace that
// has not changed gives the same bytes again.
export const WORKSPACE_ARCHIVE_FORMAT = 'researcher-workspace' as const;
export const WORKSPACE_ARCHIVE_VERSION = 1 as const;
export const WORKSPACE_ARCHIVE_MANIFEST_PATH = 'researcher-workspace.json';

export const PAPERS_FOLDER = 'papers';
export const WORKSPACE_FOLDER = 'workspace';
export const HISTORY_FOLDER = 'history';
export const RECORD_DETAILS_FILENAME = 'record-details.json';

export type WorkspaceArchiveFile = { sha256: ContentHash; bytes: number };

export type WorkspaceArchivePaper = {
  id: string;
  title: string;
  folder: string;
  isDeleted?: true;
};

export type WorkspaceArchiveManifest = {
  format: typeof WORKSPACE_ARCHIVE_FORMAT;
  schemaVersion: typeof WORKSPACE_ARCHIVE_VERSION;
  // Hash of every other field, so an altered manifest can be detected.
  checksum: ContentHash;
  // When any record last changed, not when this was exported.
  lastChangedAt?: string;
  workspaceMode?: 'SOLO' | 'LAB';
  counts: Record<string, { records: number; deleted: number }>;
  papers: WorkspaceArchivePaper[];
  history: {
    savePoints: number;
    removedSavePoints: number;
    objects: number;
    // Left out because the browser had lost part of them.
    unreadableSavePoints?: number;
  };
  files: Record<string, WorkspaceArchiveFile>;
};

export type ArchiveRecord = { id: string } & Record<string, unknown>;

// Limits that a real workspace stays far below and a hostile file does not.
export const WORKSPACE_ARCHIVE_LIMITS = {
  archiveBytes: 1_500_000_000,
  unpackedBytes: 3_000_000_000,
  fileBytes: 200_000_000,
  files: 65_000,
} as const;

// A problem the author can act on, in words they can read.
export class WorkspaceArchiveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceArchiveError';
  }
}
