import { useState } from 'react';

import { setBridgeWorkspaceSetup } from '@/local-db/data-source/bridgeSystemStore';
import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';
import { RESEARCH_BACKUP_PATH } from '@/local-db/research/researchMetadataBuilder';
import {
  CloudBackupError,
  type CloudBackupFile,
} from '@/local-db/research/workspace-archive/cloud/cloudBackupService';
import { rememberImportedBackup } from '@/local-db/research/workspace-archive/cloud/rememberImportedBackup';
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
import { describeDownloadFailure } from '@/local-db/research/workspace-backup/utils/describeCloudBackup';
import { getGoogleDriveBackup } from '@/local-db/research/workspace-backup/utils/googleDriveBackup';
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
  | { status: 'FETCHING'; percent: number }
  | { status: 'READING'; percent: number }
  | {
      status: 'REVIEW' | 'IMPORTING';
      review: WorkspaceImportReview;
      sourceName: string;
      folder?: FolderSource;
      cloudFileId?: string;
      error: string | null;
    };

type OpenedSource = {
  files: WorkspaceZip;
  folder?: FolderSource;
  cloudFileId?: string;
};

export const useWorkspaceImport = () => {
  const [state, setState] = useState<ImportState>({
    status: 'IDLE',
    error: null,
  });

  const read = async (
    sourceName: string,
    open: () => Promise<OpenedSource | null>,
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
        cloudFileId: opened.cloudFileId,
        error: null,
      });
    } catch (error) {
      setState({
        status: 'IDLE',
        error:
          error instanceof CloudBackupError
            ? describeDownloadFailure(
                { code: error.code },
                window.location.origin,
              )
            : describeWorkspaceError(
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

  const readCloudBackup = (file: CloudBackupFile) => {
    // The answer appears in the card for imports, further down the page.
    document
      .getElementById('workspace-import-title')
      ?.scrollIntoView({ behavior: 'smooth' });
    return read(file.name, async () => {
      setState({ status: 'FETCHING', percent: 0 });
      let shownPercent = 0;
      const zip = await getGoogleDriveBackup().service.download(
        file,
        (receivedBytes) => {
          const percent = Math.floor((receivedBytes / file.size) * 100);
          if (percent === shownPercent) return;
          shownPercent = percent;
          setState({ status: 'FETCHING', percent });
        },
      );
      return {
        files: await openWorkspaceZip(byteSourceFromBlob(zip)),
        cloudFileId: file.id,
      };
    });
  };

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
    const { review, sourceName, folder, cloudFileId } = state;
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
      if (cloudFileId !== undefined) {
        await rememberImportedBackup(stores, cloudFileId);
      }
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
    readCloudBackup,
    readFolder,
    readAnotherFolder,
    runImport,
    cancel: () => setState({ status: 'IDLE', error: null }),
  };
};
