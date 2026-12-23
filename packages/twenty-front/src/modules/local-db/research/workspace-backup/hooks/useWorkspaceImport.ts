import { useState } from 'react';

import { setBridgeWorkspaceSetup } from '@/local-db/data-source/bridgeSystemStore';
import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';
import { RESEARCH_BACKUP_PATH } from '@/local-db/research/researchMetadataBuilder';
import {
  parseWorkspaceManifest,
  readWorkspaceFiles,
} from '@/local-db/research/workspace-archive/workspaceArchiveRead';
import { WORKSPACE_ARCHIVE_MANIFEST_PATH } from '@/local-db/research/workspace-archive/workspaceArchiveFormat';
import {
  getWorkspaceStores,
  importWorkspace,
  isUnusedWorkspace,
} from '@/local-db/research/workspace-archive/workspaceBackup';
import {
  findWorkspaceFolder,
  openWorkspaceFolder,
} from '@/local-db/research/workspace-archive/workspaceFolder';
import {
  reviewWorkspaceImport,
  type WorkspaceImportReview,
} from '@/local-db/research/workspace-archive/workspaceImport';
import { type MergeChoice } from '@/local-db/research/workspace-archive/workspaceMergePlan';
import {
  byteSourceFromBlob,
  openWorkspaceZip,
  type WorkspaceZip,
} from '@/local-db/research/workspace-archive/workspaceZipReader';
import {
  hasFolderPermission,
  pickBackupFolder,
} from '@/local-db/research/workspace-backup/utils/backupFolderAccess';
import {
  describeImportResult,
  describeWorkspaceError,
} from '@/local-db/research/workspace-backup/utils/describeImport';
import { reopenWithNotice } from '@/local-db/research/workspace-backup/utils/importNotice';
import { describeHistoryError } from '@/local-db/research/history/researchHistoryErrors';

type FolderSource = {
  handle: FileSystemDirectoryHandle;
  manifestChecksum: ContentHash;
};

type ImportState =
  | { status: 'IDLE'; error: string | null }
  | { status: 'READING'; percent: number }
  | {
      status: 'REVIEW' | 'IMPORTING';
      review: WorkspaceImportReview;
      sourceName: string;
      folder?: FolderSource;
      error: string | null;
    };

export const useWorkspaceImport = () => {
  const [state, setState] = useState<ImportState>({
    status: 'IDLE',
    error: null,
  });

  const read = async (
    sourceName: string,
    open: () => Promise<{ files: WorkspaceZip; folder?: FolderSource } | null>,
  ) => {
    setState({ status: 'READING', percent: 0 });
    try {
      const opened = await open();
      if (opened === null) {
        setState({ status: 'IDLE', error: null });
        return;
      }
      let shownPercent = 0;
      const incoming = await readWorkspaceFiles(opened.files, (done, total) => {
        const percent = Math.floor((done / total) * 100);
        if (percent === shownPercent) return;
        shownPercent = percent;
        setState({ status: 'READING', percent });
      });
      setState({
        status: 'REVIEW',
        review: await reviewWorkspaceImport(getWorkspaceStores(), incoming),
        sourceName,
        folder: opened.folder,
        error: null,
      });
    } catch (error) {
      setState({
        status: 'IDLE',
        error: describeWorkspaceError(
          error,
          'This file could not be read. Nothing was imported.',
        ),
      });
    }
  };

  const readFile = (file: File) =>
    read(file.name, async () => ({
      files: await openWorkspaceZip(byteSourceFromBlob(file)),
    }));

  const readFolder = (handle: FileSystemDirectoryHandle) =>
    read(handle.name, async () => {
      if (!(await hasFolderPermission(handle))) return null;
      const files = await openWorkspaceFolder(
        await findWorkspaceFolder(handle),
      );
      const { checksum } = await parseWorkspaceManifest(
        await files.read(WORKSPACE_ARCHIVE_MANIFEST_PATH),
      );
      return { files, folder: { handle, manifestChecksum: checksum } };
    });

  const readAnotherFolder = async () => {
    const handle = await pickBackupFolder();
    if (handle !== null) await readFolder(handle);
  };

  const runImport = async (choices: ReadonlyMap<string, MergeChoice>) => {
    if (state.status !== 'REVIEW') return;
    const { review, sourceName, folder } = state;
    setState({ ...state, status: 'IMPORTING', error: null });
    const stores = getWorkspaceStores();
    try {
      const wasUnused = isUnusedWorkspace(review);
      const result = await importWorkspace({
        stores,
        review,
        choices,
        sourceName,
      });
      if (folder !== undefined) await stores.backup.setFolder(folder);
      const { workspaceMode } = review.incoming;
      if (wasUnused && workspaceMode !== undefined) {
        await setBridgeWorkspaceSetup(workspaceMode);
      }
      reopenWithNotice(
        RESEARCH_BACKUP_PATH,
        describeImportResult(result, sourceName),
      );
    } catch (error) {
      setState({
        ...state,
        status: 'REVIEW',
        error: describeWorkspaceError(
          error,
          `Nothing was imported. ${describeHistoryError(error)}`,
        ),
      });
    }
  };

  return {
    state,
    readFile,
    readFolder,
    readAnotherFolder,
    runImport,
    cancel: () => setState({ status: 'IDLE', error: null }),
  };
};
