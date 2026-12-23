import { useEffect, useState } from 'react';

import { getBridgeWorkspaceSetup } from '@/local-db/data-source/bridgeSystemStore';
import { downloadExportFile } from '@/local-db/research/manuscript/manuscriptExport';
import {
  backUpWorkspaceToFile,
  backUpWorkspaceToFolder,
  getWorkspaceStores,
} from '@/local-db/research/workspace-archive/workspaceBackup';
import {
  checkWorkspaceFolder,
  findWorkspaceFolder,
  type WorkspaceFolder,
  type WorkspaceFolderCheck,
} from '@/local-db/research/workspace-archive/workspaceFolder';
import {
  hasFolderPermission,
  pickBackupFolder,
} from '@/local-db/research/workspace-backup/utils/backupFolderAccess';
import {
  countOf,
  describeWorkspaceError,
} from '@/local-db/research/workspace-backup/utils/describeImport';
import { isStorageFullError } from '@/local-db/research/history/researchHistoryErrors';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

type ActiveExport = 'FILE' | 'FOLDER' | null;

const describeFolderQuestion = (
  { isUnknownVersion, editedPaths }: WorkspaceFolderCheck,
  label: string,
): string =>
  [
    ...(isUnknownVersion
      ? [
          `“${label}” holds a workspace that this browser has not seen, for example one from another computer. Import it first to keep what is new in it.`,
        ]
      : []),
    ...(editedPaths.length > 0
      ? [
          `${countOf(editedPaths.length, 'file')} in “${label}” changed outside the app: ${editedPaths.slice(0, 3).join(', ')}${editedPaths.length > 3 ? ' and others' : ''}. Saving puts the app’s version there again.`,
        ]
      : []),
  ].join(' ');

export const useWorkspaceExport = (onDone: () => Promise<void>) => {
  const [activeExport, setActiveExport] = useState<ActiveExport>(null);
  const [folderHandle, setFolderHandle] =
    useState<FileSystemDirectoryHandle | null>(null);
  const { enqueueDialog } = useDialogManager();
  const {
    enqueueErrorSnackBar,
    enqueueSuccessSnackBar,
    enqueueWarningSnackBar,
  } = useSnackBar();

  useEffect(() => {
    let isMounted = true;
    void getWorkspaceStores()
      .backup.getFolder()
      .then((folder) => {
        if (isMounted) setFolderHandle(folder?.handle ?? null);
      })
      .catch(() => undefined);
    return () => {
      isMounted = false;
    };
  }, []);

  const run = async (
    kind: Exclude<ActiveExport, null>,
    operation: () => Promise<{
      message: string;
      isStorageFull: boolean;
    } | null>,
  ) => {
    if (activeExport !== null) return;
    setActiveExport(kind);
    try {
      const done = await operation();
      if (done === null) return;
      enqueueSuccessSnackBar({ message: done.message });
      if (done.isStorageFull) {
        enqueueWarningSnackBar({
          message:
            'This browser is out of space, so no new save points were added. Your papers are all in the backup.',
        });
      }
    } catch (error) {
      enqueueErrorSnackBar({
        message: describeWorkspaceError(
          error,
          isStorageFullError(error)
            ? 'There is not enough space to write the backup.'
            : 'The workspace could not be exported. Nothing in it was changed.',
        ),
      });
    } finally {
      setActiveExport(null);
      await onDone();
    }
  };

  const workspaceMode = async () =>
    (await getBridgeWorkspaceSetup())?.workspaceMode;

  const exportToFile = () =>
    run('FILE', async () => {
      const { filename, zip, isStorageFull } = await backUpWorkspaceToFile(
        getWorkspaceStores(),
        await workspaceMode(),
      );
      downloadExportFile({
        filename,
        mimeType: 'application/zip',
        content: zip,
      });
      return { message: `Downloading ${filename}`, isStorageFull };
    });

  const writeFolder = async (
    chosen: FileSystemDirectoryHandle,
    folder: WorkspaceFolder,
    check: WorkspaceFolderCheck,
  ) => {
    const { isStorageFull } = await backUpWorkspaceToFolder({
      stores: getWorkspaceStores(),
      workspaceMode: await workspaceMode(),
      chosen,
      folder,
      check,
    });
    setFolderHandle(chosen);
    return { message: `Saved to “${folder.label}”`, isStorageFull };
  };

  const saveToFolder = (chosen: FileSystemDirectoryHandle) =>
    run('FOLDER', async () => {
      if (!(await hasFolderPermission(chosen))) return null;
      const folder = await findWorkspaceFolder(chosen);
      const check = await checkWorkspaceFolder(
        folder,
        (await getWorkspaceStores().backup.getFolder())?.manifestChecksum,
      );
      if (!check.isUnknownVersion && check.editedPaths.length === 0) {
        return writeFolder(chosen, folder, check);
      }
      enqueueDialog({
        title: 'Save over what is in the folder?',
        message: describeFolderQuestion(check, folder.label),
        buttons: [
          { title: 'Cancel' },
          {
            title: 'Save over it',
            accent: 'danger',
            role: 'confirm',
            onClick: () =>
              void run('FOLDER', () => writeFolder(chosen, folder, check)),
          },
        ],
      });
      return null;
    });

  const saveToAnotherFolder = async () => {
    const chosen = await pickBackupFolder();
    if (chosen !== null) await saveToFolder(chosen);
  };

  return {
    activeExport,
    folderHandle,
    exportToFile,
    saveToFolder,
    saveToAnotherFolder,
  };
};
