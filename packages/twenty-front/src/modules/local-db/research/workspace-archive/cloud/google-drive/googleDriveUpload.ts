import {
  CloudBackupError,
  type CloudUpload,
} from '@/local-db/research/workspace-archive/cloud/cloudBackupService';
import {
  buildDriveMetadata,
  readDriveFile,
  takeDriveFileId,
} from './googleDriveFiles';
import {
  describeDriveFailure,
  DRIVE_UPLOAD_URL,
  type DriveEnvironment,
  fetchWithin,
  MAXIMUM_ATTEMPTS,
  pauseBeforeAttempt,
  sendDriveRequest,
} from './googleDriveRequest';

// A resumable upload: Drive hands out an address, takes the file in pieces and
// can be asked how much of it has arrived.
//
// https://developers.google.com/workspace/drive/api/guides/manage-uploads

// A multiple of 256 KiB, as Drive asks.
export const DRIVE_CHUNK_BYTES = 16 * 256 * 1024;
const CHUNK_TIMEOUT = 5 * 60_000;
const MAXIMUM_RESTARTS = 2;

export const forgetDriveUpload = (upload: CloudUpload): void => {
  upload.sentBytes = 0;
  upload.fileId = undefined;
  upload.sessionUrl = undefined;
  upload.isSent = undefined;
};

const doesFileExist = async (
  environment: DriveEnvironment,
  fileId: string,
): Promise<boolean> => {
  try {
    await readDriveFile(environment, fileId);
    return true;
  } catch (error) {
    if (error instanceof CloudBackupError && error.code === 'MISSING') {
      return false;
    }
    throw error;
  }
};

const startSession = async (
  environment: DriveEnvironment,
  upload: CloudUpload,
  folderId: string,
): Promise<void> => {
  upload.fileId ??= await takeDriveFileId(environment);
  const response = await sendDriveRequest(environment, {
    method: 'POST',
    url: DRIVE_UPLOAD_URL,
    query: { uploadType: 'resumable', fields: 'id' },
    headers: {
      'X-Upload-Content-Type': 'application/zip',
      'X-Upload-Content-Length': String(upload.zip.size),
    },
    json: buildDriveMetadata({
      fileId: upload.fileId,
      folderId,
      name: upload.name,
      details: upload.details,
    }),
    accept: [409],
  });
  if (response.status === 409) {
    // An earlier try got through after all.
    upload.isSent = true;
    return;
  }
  const sessionUrl = response.headers.get('Location');
  if (sessionUrl === null) throw new CloudBackupError('UNEXPECTED');
  upload.sessionUrl = sessionUrl;
  upload.sentBytes = 0;
};

// `Range: bytes=0-42` says that 43 bytes are there, no header that none are.
const readReceivedBytes = (response: Response): number => {
  const lastByte = response.headers.get('Range')?.match(/-(\d+)$/)?.[1];
  return lastByte === undefined ? 0 : Number(lastByte) + 1;
};

// The address of the upload is its own permission, so no token goes with it.
const putBytes = (
  environment: DriveEnvironment,
  sessionUrl: string,
  range: string,
  body?: Blob,
): Promise<Response> =>
  fetchWithin(
    environment,
    sessionUrl,
    {
      method: 'PUT',
      headers: { 'Content-Range': range },
      ...(body === undefined ? {} : { body }),
    },
    CHUNK_TIMEOUT,
  );

export const sendDriveUpload = async (
  environment: DriveEnvironment,
  upload: CloudUpload,
  folderId: string,
  onProgress?: (sentBytes: number) => void,
): Promise<void> => {
  const { zip } = upload;
  const total = zip.size;
  let failures = 0;
  let restarts = 0;
  // Something was already sent when this is a second try, so ask first.
  let mustAsk = upload.sessionUrl !== undefined;
  let chunkBytes = DRIVE_CHUNK_BYTES;

  while (upload.isSent !== true) {
    if (upload.sessionUrl === undefined) {
      await startSession(environment, upload, folderId);
      mustAsk = false;
      continue;
    }
    const start = upload.sentBytes;
    const end = Math.min(start + chunkBytes, total);
    let failureCode: CloudBackupError['code'] = 'INTERRUPTED';
    try {
      const response = mustAsk
        ? await putBytes(environment, upload.sessionUrl, `bytes */${total}`)
        : await putBytes(
            environment,
            upload.sessionUrl,
            `bytes ${start}-${end - 1}/${total}`,
            zip.slice(start, end),
          );
      if (response.ok) {
        upload.sentBytes = total;
        upload.isSent = true;
        onProgress?.(total);
        return;
      }
      if (response.status === 308) {
        const received = readReceivedBytes(response);
        const isProgress = received > start;
        upload.sentBytes = received;
        onProgress?.(received);
        if (isProgress) failures = 0;
        if (isProgress || mustAsk) {
          mustAsk = false;
          continue;
        }
        // A piece went out and none of it counts. All that is left in one go
        // then does not depend on reading the answers in between.
        chunkBytes = total;
      } else {
        const { code, isPassing } = await describeDriveFailure(response);
        if (code === 'CLOUD_FULL') throw new CloudBackupError(code);
        if (!isPassing) {
          // The address is no longer good. The file may still have arrived.
          if (
            upload.fileId !== undefined &&
            (await doesFileExist(environment, upload.fileId))
          ) {
            upload.isSent = true;
            return;
          }
          restarts += 1;
          if (restarts > MAXIMUM_RESTARTS) {
            throw new CloudBackupError('UNEXPECTED');
          }
          upload.sessionUrl = undefined;
          upload.sentBytes = 0;
          onProgress?.(0);
          continue;
        }
        failureCode = code;
      }
    } catch (error) {
      if (
        !(error instanceof CloudBackupError) ||
        error.code !== 'INTERRUPTED'
      ) {
        throw error;
      }
    }
    failures += 1;
    if (failures >= MAXIMUM_ATTEMPTS) throw new CloudBackupError(failureCode);
    await environment.wait(pauseBeforeAttempt(failures));
    mustAsk = true;
  }
};
