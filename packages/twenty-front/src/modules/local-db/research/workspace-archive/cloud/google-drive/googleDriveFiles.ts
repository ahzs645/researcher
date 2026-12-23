import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';

import {
  type CloudBackupDetails,
  type CloudBackupFile,
} from '@/local-db/research/workspace-archive/cloud/cloudBackupService';
import {
  type DriveEnvironment,
  type DriveRequest,
  sendDriveRequest,
} from './googleDriveRequest';

// The files and the folder as Drive describes them. Both are found by a private
// property of this app and not by name, so the author may rename or move them.
//
// https://developers.google.com/workspace/drive/api/reference/rest/v3/files

export const GOOGLE_DRIVE_FOLDER_NAME = 'Researcher backups';

const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';
const KIND_PROPERTY = 'researcherKind';
const BACKUP_KIND = 'workspace-backup';
const FOLDER_KIND = 'backup-folder';
const FILE_FIELDS =
  'id,name,size,createdTime,trashed,sha256Checksum,appProperties';

export type DriveFile = {
  id: string;
  name?: string;
  // Drive writes whole numbers as text.
  size?: string;
  createdTime?: string;
  trashed?: boolean;
  sha256Checksum?: ContentHash;
  appProperties?: Record<string, string>;
};

const isKind = (kind: string): string =>
  `appProperties has { key='${KIND_PROPERTY}' and value='${kind}' } and trashed = false`;

const readJson = async <TValue>(
  environment: DriveEnvironment,
  request: DriveRequest,
): Promise<TValue> =>
  (await (await sendDriveRequest(environment, request)).json()) as TValue;

export const readDriveFile = (
  environment: DriveEnvironment,
  fileId: string,
): Promise<DriveFile> =>
  readJson(environment, {
    path: `/files/${encodeURIComponent(fileId)}`,
    query: { fields: FILE_FIELDS },
  });

export const listDriveFiles = async (
  environment: DriveEnvironment,
  kind: 'BACKUP' | 'FOLDER',
): Promise<DriveFile[]> => {
  const files: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const page: { files?: DriveFile[]; nextPageToken?: string } =
      await readJson(environment, {
        path: '/files',
        query: {
          q: isKind(kind === 'BACKUP' ? BACKUP_KIND : FOLDER_KIND),
          orderBy: 'createdTime desc',
          pageSize: '200',
          fields: `nextPageToken,files(${FILE_FIELDS})`,
          ...(pageToken === undefined ? {} : { pageToken }),
        },
      });
    files.push(...(page.files ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken !== undefined);
  return files;
};

// An id taken beforehand makes creating repeatable: when an answer is lost, a
// second try is told that the file is there, and no copy appears.
export const takeDriveFileId = async (
  environment: DriveEnvironment,
): Promise<string> => {
  const { ids } = await readJson<{ ids: string[] }>(environment, {
    path: '/files/generateIds',
    query: { count: '1', space: 'drive', type: 'files' },
  });
  return ids[0];
};

export const createDriveFolder = async (
  environment: DriveEnvironment,
): Promise<string> => {
  const id = await takeDriveFileId(environment);
  await sendDriveRequest(environment, {
    method: 'POST',
    path: '/files',
    query: { fields: 'id' },
    json: {
      id,
      name: GOOGLE_DRIVE_FOLDER_NAME,
      mimeType: FOLDER_MIME_TYPE,
      appProperties: { [KIND_PROPERTY]: FOLDER_KIND },
    },
    accept: [409],
  });
  return id;
};

export const trashDriveFile = async (
  environment: DriveEnvironment,
  fileId: string,
): Promise<void> => {
  await sendDriveRequest(environment, {
    method: 'PATCH',
    path: `/files/${encodeURIComponent(fileId)}`,
    query: { fields: 'id' },
    json: { trashed: true },
  });
};

export const buildDriveMetadata = ({
  fileId,
  folderId,
  name,
  details: { browserId, browserName, sha256 },
}: {
  fileId: string;
  folderId: string;
  name: string;
  details: CloudBackupDetails;
}) => ({
  id: fileId,
  name,
  mimeType: 'application/zip',
  parents: [folderId],
  description: `Saved by Researcher in ${browserName}. Import it on the Workspace backup page.`,
  appProperties: {
    [KIND_PROPERTY]: BACKUP_KIND,
    browserId,
    browserName,
    sha256,
  },
});

export const describeDriveBackup = ({
  id,
  name = 'Backup',
  size,
  createdTime,
  sha256Checksum,
  appProperties = {},
}: DriveFile): CloudBackupFile => ({
  id,
  name,
  size: Number(size ?? 0),
  createdAt: createdTime ?? '',
  browserId: appProperties.browserId,
  browserName: appProperties.browserName,
  sha256: appProperties.sha256,
  isWhole:
    sha256Checksum === undefined || sha256Checksum === appProperties.sha256,
});
