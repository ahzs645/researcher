import { blobBytes } from '@/local-db/research/workspace-archive/__tests__/workspaceTestEnvironment';

import { createFakeGoogleDrive, type FakeGoogleDrive } from './fakeGoogleDrive';

// jsdom leaves this out, and every browser has it.
if (typeof Blob.prototype.arrayBuffer !== 'function') {
  Blob.prototype.arrayBuffer = async function arrayBuffer(this: Blob) {
    return Uint8Array.from(await blobBytes(this)).buffer;
  };
}

type TokenConfig = {
  client_id: string;
  scope: string;
  callback: (response: Record<string, unknown>) => void;
  error_callback?: (error: { type: string }) => void;
};

export type FakeGoogleAnswer =
  | 'GRANT'
  | 'UNTICKED'
  | 'DENY'
  | 'CLOSE'
  | 'BLOCK'
  | 'HANG';

const wait = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// `window.google` as the script from accounts.google.com leaves it behind.
export const createFakeGoogleIdentity = (drive: FakeGoogleDrive) => {
  const requested: { config: TokenConfig; options: unknown }[] = [];
  const fake = {
    answer: 'GRANT' as FakeGoogleAnswer,
    lifetimeInSeconds: 3599,
    requested,
    revoked: [] as string[],
    google: {
      accounts: {
        oauth2: {
          initTokenClient: (config: TokenConfig) => ({
            requestAccessToken: (options?: unknown) => {
              requested.push({ config, options });
              void wait().then(() => {
                if (fake.answer === 'GRANT') {
                  config.callback(drive.issueToken(fake.lifetimeInSeconds));
                } else if (fake.answer === 'UNTICKED') {
                  config.callback({
                    ...drive.issueToken(),
                    scope: 'openid',
                  });
                } else if (fake.answer === 'DENY') {
                  config.callback({ error: 'access_denied' });
                } else if (fake.answer === 'CLOSE') {
                  config.error_callback?.({ type: 'popup_closed' });
                } else if (fake.answer === 'BLOCK') {
                  config.error_callback?.({ type: 'popup_failed_to_open' });
                }
              });
            },
          }),
          hasGrantedAllScopes: (
            { scope }: { scope?: string },
            ...scopes: string[]
          ) => scopes.every((wanted) => scope?.split(' ').includes(wanted)),
          revoke: (
            token: string,
            done?: (response: { successful: boolean; error?: string }) => void,
          ) => {
            fake.revoked.push(token);
            const successful = drive.revokeToken(token);
            void wait().then(() =>
              done?.({
                successful,
                ...(successful ? {} : { error: 'invalid_token' }),
              }),
            );
          },
        },
      },
    },
  };
  return fake;
};

const toBytes = async (body: unknown): Promise<Uint8Array> =>
  body instanceof Blob
    ? blobBytes(body)
    : new TextEncoder().encode(typeof body === 'string' ? body : '');

// The part of `Response` the app reads.
const toResponse = (status: number, headers: Headers, bytes: Uint8Array) => {
  let isRead = false;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    json: async () => JSON.parse(new TextDecoder().decode(bytes)),
    body: {
      getReader: () => ({
        read: async () => {
          const done = isRead;
          isRead = true;
          return done ? { done } : { done, value: bytes };
        },
        cancel: async () => undefined,
      }),
    },
  } as unknown as Response;
};

class Headers {
  constructor(private readonly values: Record<string, string>) {}
  get(name: string): string | null {
    const found = Object.entries(this.values).find(
      ([key]) => key.toLowerCase() === name.toLowerCase(),
    );
    return found?.[1] ?? null;
  }
}

export const createFakeFetch = (drive: FakeGoogleDrive) => {
  const state = { isOnline: true };
  const fetch = async (
    url: string,
    options: RequestInit = {},
  ): Promise<Response> => {
    if (!state.isOnline) throw new TypeError('Failed to fetch');
    const response = drive.handle({
      method: options.method ?? 'GET',
      url,
      headers: Object.fromEntries(
        Object.entries((options.headers ?? {}) as Record<string, string>).map(
          ([name, value]) => [name.toLowerCase(), value],
        ),
      ),
      body: await toBytes(options.body),
    });
    if (response === 'LOST') throw new TypeError('Failed to fetch');
    const { status, headers = {}, body } = response;
    return toResponse(
      status,
      new Headers(headers) as unknown as Headers,
      body instanceof Uint8Array
        ? body
        : new TextEncoder().encode(JSON.stringify(body ?? null)),
    );
  };
  return {
    fetch: fetch as unknown as typeof window.fetch,
    setOnline: (isOnline: boolean) => {
      state.isOnline = isOnline;
      jest.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(isOnline);
    },
  };
};

export const setUpFakeGoogle = () => {
  const time = { now: Date.parse('2026-12-01T09:00:00.000Z') };
  const drive = createFakeGoogleDrive({
    // A second passes with everything that is asked.
    clock: () => new Date((time.now += 1000)),
  });
  const identity = createFakeGoogleIdentity(drive);
  const network = createFakeFetch(drive);
  (window as unknown as { google?: unknown }).google = identity.google;
  return { time, drive, identity, network };
};
