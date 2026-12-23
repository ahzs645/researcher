import {
  CloudBackupError,
  type CloudBackupErrorCode,
} from '@/local-db/research/workspace-archive/cloud/cloudBackupService';
import { type GoogleSession } from './googleIdentity';

// One request to the Drive API: the token goes into a header and nowhere else,
// passing trouble is waited out, and what is left becomes an error the app has
// words for.
//
// https://developers.google.com/workspace/drive/api/guides/handle-errors

const API_URL = 'https://www.googleapis.com/drive/v3';
export const DRIVE_UPLOAD_URL =
  'https://www.googleapis.com/upload/drive/v3/files';

export const MAXIMUM_ATTEMPTS = 5;
const REQUEST_TIMEOUT = 60_000;

export type DriveEnvironment = {
  session: GoogleSession;
  fetch: typeof fetch;
  wait: (milliseconds: number) => Promise<void>;
};

const RATE_LIMIT_REASONS = new Set([
  'rateLimitExceeded',
  'userRateLimitExceeded',
]);
const CODE_BY_REASON: Record<string, CloudBackupErrorCode> = {
  storageQuotaExceeded: 'CLOUD_FULL',
  teamDriveFileLimitExceeded: 'CLOUD_FULL',
  numChildrenInNonRootLimitExceeded: 'CLOUD_FULL',
  activeItemCreationLimitExceeded: 'CLOUD_FULL',
  domainPolicy: 'BLOCKED_BY_ADMINISTRATOR',
  accessNotConfigured: 'SERVICE_NOT_ENABLED',
  SERVICE_DISABLED: 'SERVICE_NOT_ENABLED',
  dailyLimitExceeded: 'BUSY',
  insufficientPermissions: 'PERMISSION_INCOMPLETE',
  ACCESS_TOKEN_SCOPE_INSUFFICIENT: 'PERMISSION_INCOMPLETE',
};

type DriveErrorBody = {
  error?: {
    errors?: { reason?: unknown }[];
    details?: { reason?: unknown }[];
  };
};

const readReasons = async (response: Response): Promise<string[]> => {
  try {
    const { error } = (await response.json()) as DriveErrorBody;
    return [...(error?.errors ?? []), ...(error?.details ?? [])].flatMap(
      ({ reason }) => (typeof reason === 'string' ? [reason] : []),
    );
  } catch {
    return [];
  }
};

export type DriveFailure = { code: CloudBackupErrorCode; isPassing: boolean };

export const describeDriveFailure = async (
  response: Response,
): Promise<DriveFailure> => {
  const { status } = response;
  if (status === 401) return { code: 'ACCESS_WITHDRAWN', isPassing: false };
  if (status === 404) return { code: 'MISSING', isPassing: false };
  if (status === 429 || status >= 500) return { code: 'BUSY', isPassing: true };
  const reasons = await readReasons(response);
  if (reasons.some((reason) => RATE_LIMIT_REASONS.has(reason))) {
    return { code: 'BUSY', isPassing: true };
  }
  const known = reasons.find((reason) => Object.hasOwn(CODE_BY_REASON, reason));
  return {
    code: known === undefined ? 'UNEXPECTED' : CODE_BY_REASON[known],
    isPassing: false,
  };
};

// 1, 2, 4, 8 seconds, and a little more so that two tabs do not go in step.
export const pauseBeforeAttempt = (attempt: number): number =>
  1000 * 2 ** (attempt - 1) + Math.random() * 250;

export const networkError = (): CloudBackupError =>
  new CloudBackupError(navigator.onLine === false ? 'OFFLINE' : 'INTERRUPTED');

// A connection that hangs looks the same as one that is lost.
export const fetchWithin = async (
  { fetch }: DriveEnvironment,
  url: string,
  options: RequestInit,
  timeoutInMs: number,
): Promise<Response> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutInMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw networkError();
  } finally {
    clearTimeout(timeout);
  }
};

export type DriveRequest = {
  method?: 'GET' | 'POST' | 'PATCH';
  // Below the API's address, or the whole address of an upload.
  path?: string;
  url?: string;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  json?: unknown;
  // Statuses the caller wants to see for itself.
  accept?: number[];
};

export const sendDriveRequest = async (
  environment: DriveEnvironment,
  {
    method = 'GET',
    path = '',
    url = `${API_URL}${path}`,
    query = {},
    headers = {},
    json,
    accept = [],
  }: DriveRequest,
): Promise<Response> => {
  const address = `${url}?${new URLSearchParams(query).toString()}`;
  for (let attempt = 1; ; attempt += 1) {
    const token = environment.session.getToken();
    if (token === undefined) throw new CloudBackupError('SIGN_IN_NEEDED');
    let failure: CloudBackupErrorCode;
    try {
      const response = await fetchWithin(
        environment,
        address,
        {
          method,
          headers: {
            ...headers,
            Authorization: `Bearer ${token}`,
            ...(json === undefined
              ? {}
              : { 'Content-Type': 'application/json; charset=UTF-8' }),
          },
          ...(json === undefined ? {} : { body: JSON.stringify(json) }),
        },
        REQUEST_TIMEOUT,
      );
      if (response.ok || accept.includes(response.status)) return response;
      const { code, isPassing } = await describeDriveFailure(response);
      if (code === 'ACCESS_WITHDRAWN') environment.session.forgetToken();
      if (!isPassing) {
        throw new CloudBackupError(code, `${code} (${response.status})`);
      }
      failure = code;
    } catch (error) {
      if (
        !(error instanceof CloudBackupError) ||
        error.code !== 'INTERRUPTED'
      ) {
        throw error;
      }
      failure = error.code;
    }
    if (attempt === MAXIMUM_ATTEMPTS) throw new CloudBackupError(failure);
    await environment.wait(pauseBeforeAttempt(attempt));
  }
};
