import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';

// What the backup page needs from a place on the internet that keeps files.
// Google Drive is the first one. Another service implements this type and is
// handed to `createCloudBackup`, which does not know the difference.

export type CloudAccount = { name?: string; email?: string };

// Kept with each backup, so that another browser can tell where it is from
// without downloading it.
export type CloudBackupDetails = {
  browserId: string;
  browserName: string;
  // The fingerprint of the ZIP when it left this browser.
  sha256: ContentHash;
};

export type CloudBackupFile = Partial<CloudBackupDetails> & {
  id: string;
  name: string;
  createdAt: string;
  size: number;
  // What the service holds has the fingerprint it had when it was sent.
  isWhole: boolean;
};

// An upload that can be carried on after an interruption. It lives in memory
// only: the address in it lets anyone who knows it write to the upload.
export type CloudUpload = {
  readonly name: string;
  readonly zip: Blob;
  readonly details: CloudBackupDetails;
  sentBytes: number;
  fileId?: string;
  sessionUrl?: string;
  isSent?: boolean;
};

export type CloudBackupService = {
  id: string;
  // For the author, “Google Drive”.
  name: string;
  folderName: string;
  // Opens the service's own window, so it must follow a click.
  connect: (options: {
    clientId: string;
    accountHint?: string;
    signal?: AbortSignal;
  }) => Promise<CloudAccount>;
  // False again once the permission has run out.
  isConnected: () => boolean;
  // Withdraws the permission at the service, not only here. False when the
  // service could not be told.
  disconnect: () => Promise<boolean>;
  // Newest first, and only the backups this app made.
  list: () => Promise<CloudBackupFile[]>;
  // Resolves once the service holds the file and its size and fingerprint are
  // the ones that were sent.
  upload: (
    upload: CloudUpload,
    onProgress?: (sentBytes: number) => void,
  ) => Promise<{ file: CloudBackupFile; isNewFolder: boolean }>;
  download: (
    file: CloudBackupFile,
    onProgress?: (receivedBytes: number) => void,
  ) => Promise<Blob>;
  moveToTrash: (file: CloudBackupFile) => Promise<void>;
};

export type CloudBackupErrorCode =
  | 'OFFLINE'
  | 'INTERRUPTED'
  | 'SCRIPT_UNAVAILABLE'
  | 'POPUP_BLOCKED'
  | 'POPUP_CLOSED'
  | 'CANCELLED'
  | 'PERMISSION_DENIED'
  | 'PERMISSION_INCOMPLETE'
  | 'SIGN_IN_NEEDED'
  | 'ACCESS_WITHDRAWN'
  | 'BLOCKED_BY_ADMINISTRATOR'
  | 'SERVICE_NOT_ENABLED'
  | 'CLOUD_FULL'
  | 'BUSY'
  | 'MISSING'
  | 'NOT_WHOLE'
  | 'ANOTHER_TAB'
  | 'UNEXPECTED';

// Never holds an answer of the service word for word: those can repeat what was
// sent, and errors end up in logs.
export class CloudBackupError extends Error {
  readonly code: CloudBackupErrorCode;

  constructor(code: CloudBackupErrorCode, detail: string = code) {
    super(detail);
    this.name = 'CloudBackupError';
    this.code = code;
  }
}

export const cloudErrorCode = (error: unknown): CloudBackupErrorCode | null =>
  error instanceof CloudBackupError ? error.code : null;
