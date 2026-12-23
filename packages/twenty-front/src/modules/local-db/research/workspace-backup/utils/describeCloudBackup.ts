import {
  type CloudActivity,
  type CloudBackupFailure,
} from '@/local-db/research/workspace-archive/cloud/cloudBackup';
import { type CloudBackupFile } from '@/local-db/research/workspace-archive/cloud/cloudBackupService';

export const GOOGLE_PERMISSIONS_URL =
  'https://myaccount.google.com/permissions';

// What happened, that nothing here is lost, and what to do. `origin` is the
// address Google has to know this site by.
export const describeCloudFailure = (
  failure: CloudBackupFailure,
  origin: string,
): string => {
  switch (failure.code) {
    case 'OFFLINE':
      return 'There is no internet connection. Your work is safe in this browser. Save again when you are back online.';
    case 'INTERRUPTED':
      return 'The connection to Google Drive was lost. Your work is safe in this browser.';
    case 'SCRIPT_UNAVAILABLE':
      return 'Google’s sign-in could not be loaded. An ad blocker or a strict privacy setting may be blocking accounts.google.com.';
    case 'POPUP_BLOCKED':
      return 'The browser blocked Google’s window. Allow pop-ups for this site, or press the button once more.';
    case 'POPUP_CLOSED':
      return `Google’s window was closed before it was done. If it showed “origin_mismatch”, add ${origin} to the client’s Authorized JavaScript origins. A change there can take from five minutes to a few hours.`;
    case 'CANCELLED':
      return 'Connecting was cancelled.';
    case 'PERMISSION_DENIED':
      return 'Google Drive was not connected, because the permission was not given.';
    case 'PERMISSION_INCOMPLETE':
      return 'The permission for Google Drive was left unticked, so nothing can be saved there. Connect again and tick it.';
    case 'SIGN_IN_NEEDED':
      return 'Google’s permission has run out. It lasts about an hour. Continue to finish saving.';
    case 'ACCESS_WITHDRAWN':
      return 'Google no longer accepts this connection, for example because access was removed in your Google account. Connect again to go on.';
    case 'BLOCKED_BY_ADMINISTRATOR':
      return 'The administrator of this Google account does not allow apps like this one to use Drive. Ask them, or use another account.';
    case 'SERVICE_NOT_ENABLED':
      return 'The Google Drive API is not switched on in the Google Cloud project of this client ID. Switch it on, wait a few minutes and connect again.';
    case 'CLOUD_FULL':
      return 'Your Google Drive is full, so nothing was saved there. Free some space in Drive and save again. Your work is safe in this browser.';
    case 'BUSY':
      return 'Google Drive is too busy to answer. Your work is safe in this browser. Try again in a few minutes.';
    case 'MISSING':
      return 'The file or its folder is no longer in Google Drive. If you deleted the folder, look in Drive’s trash. Saving again makes a new one.';
    case 'NOT_WHOLE':
      return 'The file in Google Drive is not the one that was sent, so it does not count as a backup. Save again.';
    case 'ANOTHER_TAB':
      return 'Another tab is saving to Google Drive right now.';
    case 'EXPORT_FAILED':
      return (
        failure.text ??
        'The workspace could not be packed for saving. Nothing in it was changed.'
      );
    default:
      return 'Google Drive gave an answer that Researcher does not understand. Your work is safe in this browser. Try again later.';
  }
};

export const describeDownloadFailure = (
  failure: CloudBackupFailure,
  origin: string,
): string =>
  `${
    failure.code === 'NOT_WHOLE'
      ? 'This backup is damaged: it is not the file that was saved.'
      : failure.code === 'INTERRUPTED'
        ? 'The connection was lost while fetching the backup.'
        : failure.code === 'SIGN_IN_NEEDED'
          ? 'Google’s permission has run out. Continue, then choose the backup again.'
          : describeCloudFailure(failure, origin)
  } Nothing was imported.`;

export const describeCloudActivity = (activity: CloudActivity): string => {
  switch (activity.kind) {
    case 'CONNECTING':
      return 'Waiting for you in Google’s window…';
    case 'LOOKING':
      return 'Looking at the backups in Google Drive…';
    case 'PREPARING':
      return 'Packing the workspace…';
    case 'SENDING':
      return `Sending to Google Drive: ${activity.percent}%. Keep this tab open.`;
    case 'CHECKING':
      return 'Checking that all of it arrived…';
  }
};

export const formatFileSize = (bytes: number): string =>
  bytes < 1_000_000
    ? `${Math.max(1, Math.round(bytes / 1000))} kB`
    : `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;

export const describeOrigin = (
  { browserId, browserName }: CloudBackupFile,
  ownBrowserId: string | undefined,
): string =>
  browserId !== undefined && browserId === ownBrowserId
    ? 'this browser'
    : (browserName ?? 'another browser');
