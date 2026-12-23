import { CloudBackupError } from '@/local-db/research/workspace-archive/cloud/cloudBackupService';

// Google Identity Services, the token model: a window of Google's own asks the
// author and hands this page a token that lasts about an hour. The token stays
// in this file's memory and goes nowhere but into requests to Google.
//
// https://developers.google.com/identity/oauth2/web/guides/use-token-model

export const GOOGLE_IDENTITY_SCRIPT_URL =
  'https://accounts.google.com/gsi/client';
// Only files this app made, or the author opened with it.
export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

type TokenResponse = {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
};

type TokenClient = {
  requestAccessToken: (options?: {
    prompt?: string;
    login_hint?: string;
  }) => void;
};

type GoogleOAuth = {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    include_granted_scopes?: boolean;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: { type?: string }) => void;
  }) => TokenClient;
  hasGrantedAllScopes: (response: TokenResponse, scope: string) => boolean;
  revoke: (
    accessToken: string,
    done?: (response: { successful?: boolean; error?: string }) => void,
  ) => void;
};

type WindowWithGoogle = Window & {
  google?: { accounts?: { oauth2?: GoogleOAuth } };
};

// Asked for again a little early, so no request starts with a dying token.
const EXPIRY_MARGIN = 60_000;
const SCRIPT_TIMEOUT = 20_000;
const REVOKE_TIMEOUT = 10_000;

const readGoogleOAuth = (): GoogleOAuth | undefined =>
  (window as WindowWithGoogle).google?.accounts?.oauth2;

let scriptPromise: Promise<GoogleOAuth> | null = null;

// Google asks that the script comes from its own address, never from a copy.
// It is not on the page until the author connects.
const loadGoogleOAuth = (): Promise<GoogleOAuth> => {
  const loaded = readGoogleOAuth();
  if (loaded !== undefined) return Promise.resolve(loaded);
  scriptPromise ??= new Promise<GoogleOAuth>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      scriptPromise = null;
      reject(
        new CloudBackupError(
          navigator.onLine === false ? 'OFFLINE' : 'SCRIPT_UNAVAILABLE',
        ),
      );
    };
    const timeout = window.setTimeout(fail, SCRIPT_TIMEOUT);
    script.src = GOOGLE_IDENTITY_SCRIPT_URL;
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      const oauth = readGoogleOAuth();
      if (oauth === undefined) {
        fail();
        return;
      }
      window.clearTimeout(timeout);
      scriptPromise = null;
      resolve(oauth);
    };
    document.head.append(script);
  });
  return scriptPromise;
};

const tokenErrorCode = (error: string | undefined) =>
  error === 'access_denied'
    ? 'PERMISSION_DENIED'
    : error === 'admin_policy_enforced'
      ? 'BLOCKED_BY_ADMINISTRATOR'
      : 'UNEXPECTED';

const popupErrorCode = (type: string | undefined) =>
  type === 'popup_failed_to_open'
    ? 'POPUP_BLOCKED'
    : type === 'popup_closed'
      ? 'POPUP_CLOSED'
      : 'UNEXPECTED';

export type GoogleSession = {
  requestToken: (options: {
    clientId: string;
    accountHint?: string;
    signal?: AbortSignal;
  }) => Promise<void>;
  // Undefined when there is none or it has run out.
  getToken: () => string | undefined;
  forgetToken: () => void;
  revoke: () => Promise<boolean>;
};

export const createGoogleSession = (
  now: () => number = Date.now,
): GoogleSession => {
  let token: { value: string; expiresAt: number } | null = null;

  const getToken = () =>
    token !== null && now() < token.expiresAt ? token.value : undefined;

  return {
    requestToken: async ({ clientId, accountHint, signal }) => {
      const oauth = await loadGoogleOAuth();
      await new Promise<void>((resolve, reject) => {
        const cancel = () => reject(new CloudBackupError('CANCELLED'));
        if (signal?.aborted === true) {
          cancel();
          return;
        }
        // Google says nothing when its window hangs, so the author can stop.
        signal?.addEventListener('abort', cancel, { once: true });
        oauth
          .initTokenClient({
            client_id: clientId,
            scope: GOOGLE_DRIVE_SCOPE,
            // Whatever else the author once allowed is of no use here.
            include_granted_scopes: false,
            callback: (response) => {
              if (signal?.aborted === true) return;
              const lifetime = Number(response.expires_in);
              if (
                response.error !== undefined ||
                typeof response.access_token !== 'string' ||
                !Number.isFinite(lifetime)
              ) {
                reject(new CloudBackupError(tokenErrorCode(response.error)));
                return;
              }
              // Google lets people leave a permission unticked.
              if (!oauth.hasGrantedAllScopes(response, GOOGLE_DRIVE_SCOPE)) {
                reject(new CloudBackupError('PERMISSION_INCOMPLETE'));
                return;
              }
              token = {
                value: response.access_token,
                expiresAt: now() + lifetime * 1000 - EXPIRY_MARGIN,
              };
              resolve();
            },
            error_callback: ({ type }) =>
              reject(new CloudBackupError(popupErrorCode(type))),
          })
          .requestAccessToken(
            accountHint === undefined
              ? { prompt: 'select_account' }
              : // Asks nothing that was answered before.
                { prompt: '', login_hint: accountHint },
          );
      });
    },
    getToken,
    forgetToken: () => {
      token = null;
    },
    revoke: async () => {
      const value = getToken();
      token = null;
      const oauth = readGoogleOAuth();
      if (value === undefined || oauth === undefined) return false;
      return new Promise<boolean>((resolve) => {
        const timeout = window.setTimeout(() => resolve(false), REVOKE_TIMEOUT);
        oauth.revoke(value, ({ successful }) => {
          window.clearTimeout(timeout);
          resolve(successful === true);
        });
      });
    },
  };
};
