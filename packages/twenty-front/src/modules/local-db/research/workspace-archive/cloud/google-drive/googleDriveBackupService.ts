import { hashBytes } from '@/local-db/research/history/researchHistoryHash';

import { WORKSPACE_ARCHIVE_LIMITS } from '@/local-db/research/workspace-archive/workspaceArchiveFormat';
import {
  type CloudBackupFile,
  type CloudBackupService,
  CloudBackupError,
  type CloudUpload,
} from '@/local-db/research/workspace-archive/cloud/cloudBackupService';
import {
  createDriveFolder,
  describeDriveBackup,
  type DriveFile,
  GOOGLE_DRIVE_FOLDER_NAME,
  listDriveFiles,
  readDriveFile,
  trashDriveFile,
} from './googleDriveFiles';
import {
  type DriveEnvironment,
  networkError,
  sendDriveRequest,
} from './googleDriveRequest';
import { forgetDriveUpload, sendDriveUpload } from './googleDriveUpload';
import { createGoogleSession, type GoogleSession } from './googleIdentity';

const DOWNLOAD_ATTEMPTS = 3;
const CHECKSUM_ATTEMPTS = 3;

const hashBlob = async (blob: Blob) =>
  hashBytes(new Uint8Array(await blob.arrayBuffer()));

const readBody = async (
  response: Response,
  onProgress?: (receivedBytes: number) => void,
): Promise<Blob> => {
  if (response.body === null) return response.blob();
  const reader = response.body.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.length;
    if (received > WORKSPACE_ARCHIVE_LIMITS.archiveBytes) {
      await reader.cancel();
      throw new CloudBackupError('NOT_WHOLE');
    }
    parts.push(value as Uint8Array<ArrayBuffer>);
    onProgress?.(received);
  }
  return new Blob(parts, { type: 'application/zip' });
};

export const createGoogleDriveBackupService = ({
  session = createGoogleSession(),
  fetch = (...parameters) => window.fetch(...parameters),
  wait = (milliseconds) =>
    new Promise((resolve) => window.setTimeout(resolve, milliseconds)),
}: Partial<DriveEnvironment> & {
  session?: GoogleSession;
} = {}): CloudBackupService => {
  const environment: DriveEnvironment = { session, fetch, wait };
  // A folder made a moment ago is not always found by a search yet.
  let knownFolderId: string | undefined;

  const findFolder = async (): Promise<string | undefined> => {
    if (knownFolderId !== undefined) {
      try {
        const folder = await readDriveFile(environment, knownFolderId);
        if (folder.trashed !== true) return knownFolderId;
      } catch (error) {
        if (!(error instanceof CloudBackupError) || error.code !== 'MISSING') {
          throw error;
        }
      }
      knownFolderId = undefined;
    }
    return (await listDriveFiles(environment, 'FOLDER'))[0]?.id;
  };

  const download = async (
    file: CloudBackupFile,
    onProgress?: (receivedBytes: number) => void,
  ): Promise<Blob> => {
    if (file.size > WORKSPACE_ARCHIVE_LIMITS.archiveBytes) {
      throw new CloudBackupError('NOT_WHOLE');
    }
    for (let attempt = 1; ; attempt += 1) {
      const response = await sendDriveRequest(environment, {
        path: `/files/${encodeURIComponent(file.id)}`,
        query: { alt: 'media' },
      });
      try {
        return await readBody(response, onProgress);
      } catch (error) {
        if (error instanceof CloudBackupError) throw error;
        if (attempt === DOWNLOAD_ATTEMPTS) throw networkError();
      }
    }
  };

  const verify = async (
    fileId: string,
    { zip, details }: CloudUpload,
  ): Promise<DriveFile> => {
    let file = await readDriveFile(environment, fileId);
    // Drive promises the fingerprint “if available”.
    for (
      let attempt = 1;
      file.sha256Checksum === undefined && attempt < CHECKSUM_ATTEMPTS;
      attempt += 1
    ) {
      await wait(1000 * attempt);
      file = await readDriveFile(environment, fileId);
    }
    const isSameSize = Number(file.size) === zip.size;
    const sha256 =
      !isSameSize || file.sha256Checksum !== undefined
        ? file.sha256Checksum
        : await hashBlob(await download(describeDriveBackup(file)));
    if (!isSameSize || sha256 !== details.sha256) {
      throw new CloudBackupError('NOT_WHOLE');
    }
    return file;
  };

  return {
    id: 'google-drive',
    name: 'Google Drive',
    folderName: GOOGLE_DRIVE_FOLDER_NAME,
    connect: async (options) => {
      await session.requestToken(options);
      // Another account may be in use from here on.
      knownFolderId = undefined;
      try {
        const response = await sendDriveRequest(environment, {
          path: '/about',
          query: { fields: 'user(displayName,emailAddress)' },
        });
        const { user } = (await response.json()) as {
          user?: { displayName?: string; emailAddress?: string };
        };
        return { name: user?.displayName, email: user?.emailAddress };
      } catch (error) {
        // Connected is only what works.
        session.forgetToken();
        throw error;
      }
    },
    isConnected: () => session.getToken() !== undefined,
    disconnect: () => {
      knownFolderId = undefined;
      return session.revoke();
    },
    list: async () =>
      (await listDriveFiles(environment, 'BACKUP')).map(describeDriveBackup),
    upload: async (upload, onProgress) => {
      let isNewFolder = false;
      if (upload.isSent !== true) {
        let folderId = await findFolder();
        if (folderId === undefined) {
          folderId = await createDriveFolder(environment);
          isNewFolder = true;
        }
        knownFolderId = folderId;
        await sendDriveUpload(environment, upload, folderId, onProgress);
      }
      try {
        const file = await verify(upload.fileId as string, upload);
        // Its folder was thrown away while it was on its way.
        if (file.trashed === true) throw new CloudBackupError('MISSING');
        return { file: describeDriveBackup(file), isNewFolder };
      } catch (error) {
        if (
          error instanceof CloudBackupError &&
          ['NOT_WHOLE', 'MISSING'].includes(error.code)
        ) {
          forgetDriveUpload(upload);
        }
        throw error;
      }
    },
    download: async (file, onProgress) => {
      const zip = await download(file, onProgress);
      if (file.sha256 !== undefined && (await hashBlob(zip)) !== file.sha256) {
        throw new CloudBackupError('NOT_WHOLE');
      }
      return zip;
    },
    moveToTrash: (file) => trashDriveFile(environment, file.id),
  };
};
