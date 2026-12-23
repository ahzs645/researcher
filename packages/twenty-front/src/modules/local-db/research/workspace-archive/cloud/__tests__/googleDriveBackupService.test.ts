import { setUpFakeGoogle } from './fakeGoogleBrowser';

import { hashBytes } from '@/local-db/research/history/researchHistoryHash';
import { blobBytes } from '@/local-db/research/workspace-archive/__tests__/workspaceTestEnvironment';

import {
  type CloudBackupErrorCode,
  type CloudUpload,
} from '@/local-db/research/workspace-archive/cloud/cloudBackupService';
import { createGoogleDriveBackupService } from '@/local-db/research/workspace-archive/cloud/google-drive/googleDriveBackupService';
import { DRIVE_CHUNK_BYTES } from '@/local-db/research/workspace-archive/cloud/google-drive/googleDriveUpload';
import {
  createGoogleSession,
  GOOGLE_DRIVE_SCOPE,
  GOOGLE_IDENTITY_SCRIPT_URL,
} from '@/local-db/research/workspace-archive/cloud/google-drive/googleIdentity';
import {
  type FakeRequest,
  type FakeResponse,
} from '@/local-db/research/workspace-archive/cloud/__tests__/fakeGoogleDrive';

const CLIENT_ID = '123-abc.apps.googleusercontent.com';

const setUp = () => {
  const google = setUpFakeGoogle();
  const waits: number[] = [];
  const service = createGoogleDriveBackupService({
    session: createGoogleSession(() => google.time.now),
    fetch: google.network.fetch,
    wait: async (milliseconds) => {
      waits.push(milliseconds);
    },
  });
  return {
    ...google,
    waits,
    service,
    connect: () => service.connect({ clientId: CLIENT_ID }),
  };
};

const buildUpload = async (size = 1000): Promise<CloudUpload> => {
  const bytes = Uint8Array.from({ length: size }, (_, index) => index % 251);
  return {
    name: 'researcher-workspace-2026-12-01-0900.zip',
    zip: new Blob([bytes], { type: 'application/zip' }),
    details: {
      browserId: 'browser-1',
      browserName: 'Chrome on Mac',
      sha256: await hashBytes(bytes),
    },
    sentBytes: 0,
  };
};

const expectCode = (promise: Promise<unknown>, code: CloudBackupErrorCode) =>
  expect(promise).rejects.toMatchObject({ name: 'CloudBackupError', code });

// Jest compares megabytes one number at a time.
const expectSameBytes = async (bytes: Uint8Array, zip: Blob) =>
  expect(Buffer.compare(bytes, await blobBytes(zip))).toBe(0);

const isPiece = ({ method, headers }: FakeRequest) =>
  method === 'PUT' && !headers['content-range'].startsWith('bytes */');

const when =
  (matches: (request: FakeRequest) => boolean, outcome: never | unknown) =>
  (request: FakeRequest) =>
    matches(request)
      ? (outcome as FakeResponse | 'LOST' | 'LOST_ANSWER')
      : undefined;

const refusal = (status: number, reason: string): FakeResponse => ({
  status,
  body: { error: { code: status, errors: [{ reason }] } },
});

const backups = ({ drive }: ReturnType<typeof setUp>) =>
  drive
    .visible()
    .filter(({ appProperties }) => appProperties.sha256 !== undefined);

afterEach(() => {
  jest.restoreAllMocks();
  delete (window as unknown as { google?: unknown }).google;
});

describe('connecting to Google Drive', () => {
  it('asks for nothing but the files this app makes', async () => {
    const { identity, service, connect } = setUp();
    expect(service.isConnected()).toBe(false);
    expect(await connect()).toEqual({
      name: 'Test Author',
      email: 'author@example.org',
    });
    expect(service.isConnected()).toBe(true);
    expect(identity.requested[0].config).toMatchObject({
      client_id: CLIENT_ID,
      scope: GOOGLE_DRIVE_SCOPE,
    });
    expect(identity.requested[0].options).toEqual({ prompt: 'select_account' });
  });

  it('does not ask again for what was answered before', async () => {
    const { identity, service } = setUp();
    await service.connect({
      clientId: CLIENT_ID,
      accountHint: 'a@example.org',
    });
    expect(identity.requested[0].options).toEqual({
      prompt: '',
      login_hint: 'a@example.org',
    });
  });

  it('keeps the token out of addresses, storage and the page', async () => {
    const { drive, service, connect } = setUp();
    await connect();
    await service.upload(await buildUpload());
    const [file] = await service.list();
    await service.download(file);
    const secret = /ya29/;
    for (const { url, body } of drive.requests) {
      expect(url).not.toMatch(secret);
      expect(new TextDecoder().decode(body)).not.toMatch(secret);
    }
    expect(JSON.stringify({ ...window.localStorage })).not.toMatch(secret);
    expect(JSON.stringify({ ...window.sessionStorage })).not.toMatch(secret);
    expect(document.documentElement.outerHTML).not.toMatch(secret);
    // Nor to the address of an upload, which is a permission by itself.
    for (const request of drive.requests.filter(isPiece)) {
      expect(request.headers.authorization).toBeUndefined();
    }
  });

  it.each([
    ['BLOCK', 'POPUP_BLOCKED'],
    ['CLOSE', 'POPUP_CLOSED'],
    ['DENY', 'PERMISSION_DENIED'],
    ['UNTICKED', 'PERMISSION_INCOMPLETE'],
  ] as const)('tells apart how it failed: %s', async (answer, code) => {
    const { identity, service, connect } = setUp();
    identity.answer = answer;
    await expectCode(connect(), code);
    expect(service.isConnected()).toBe(false);
  });

  it('can be stopped when Google never answers', async () => {
    const { identity, service } = setUp();
    identity.answer = 'HANG';
    const controller = new AbortController();
    const connecting = service.connect({
      clientId: CLIENT_ID,
      signal: controller.signal,
    });
    await Promise.resolve();
    controller.abort();
    await expectCode(connecting, 'CANCELLED');
  });

  it('is not connected when the Drive API is switched off', async () => {
    const { drive, service, connect } = setUp();
    drive.interferences.push(() => refusal(403, 'accessNotConfigured'));
    await expectCode(connect(), 'SERVICE_NOT_ENABLED');
    expect(service.isConnected()).toBe(false);
  });

  it('withdraws the permission at Google', async () => {
    const { identity, service, connect } = setUp();
    await connect();
    expect(await service.disconnect()).toBe(true);
    expect(identity.revoked).toHaveLength(1);
    expect(service.isConnected()).toBe(false);
    // Without a living token there is nothing to withdraw it with.
    expect(await service.disconnect()).toBe(false);
  });

  it('notices that the hour is over, and that access was withdrawn', async () => {
    const { time, drive, service, connect } = setUp();
    await connect();
    time.now += 3_600_000;
    expect(service.isConnected()).toBe(false);
    await expectCode(service.list(), 'SIGN_IN_NEEDED');
    await connect();
    drive.revokeEverything();
    await expectCode(service.list(), 'ACCESS_WITHDRAWN');
    expect(service.isConnected()).toBe(false);
  });
});

describe('the script from Google', () => {
  const watchScripts = (react: (script: HTMLScriptElement) => void) => {
    const scripts: HTMLScriptElement[] = [];
    jest.spyOn(document.head, 'append').mockImplementation((node) => {
      scripts.push(node as HTMLScriptElement);
      setTimeout(() => react(node as HTMLScriptElement), 0);
    });
    return scripts;
  };

  it('comes when the author connects, and only once', async () => {
    const { identity, service, connect } = setUp();
    delete (window as unknown as { google?: unknown }).google;
    const scripts = watchScripts((script) => {
      (window as unknown as { google?: unknown }).google = identity.google;
      script.onload?.(new Event('load'));
    });
    expect(service.isConnected()).toBe(false);
    await expectCode(service.list(), 'SIGN_IN_NEEDED');
    expect(scripts).toHaveLength(0);
    await connect();
    await connect();
    expect(scripts.map(({ src }) => src)).toEqual([GOOGLE_IDENTITY_SCRIPT_URL]);
  });

  it('says when it is blocked, and can be tried again', async () => {
    const { identity, connect } = setUp();
    delete (window as unknown as { google?: unknown }).google;
    let isBlocked = true;
    watchScripts((script) => {
      if (isBlocked) {
        script.onerror?.(new Event('error'));
        return;
      }
      (window as unknown as { google?: unknown }).google = identity.google;
      script.onload?.(new Event('load'));
    });
    await expectCode(connect(), 'SCRIPT_UNAVAILABLE');
    isBlocked = false;
    await connect();
  });
});

describe('uploading to Google Drive', () => {
  it('puts dated files into one folder of its own', async () => {
    const setup = setUp();
    const { drive, service, connect } = setup;
    await connect();
    const first = await service.upload(await buildUpload());
    const second = await service.upload(await buildUpload(2000));
    expect(first.isNewFolder).toBe(true);
    expect(second.isNewFolder).toBe(false);
    const folders = drive
      .visible()
      .filter(({ mimeType }) => mimeType.includes('folder'));
    expect(folders.map(({ name }) => name)).toEqual(['Researcher backups']);
    expect(backups(setup).map(({ parents }) => parents)).toEqual([
      [folders[0].id],
      [folders[0].id],
    ]);
    const listed = await service.list();
    expect(listed.map(({ size }) => size)).toEqual([2000, 1000]);
    expect(listed[0]).toMatchObject({
      browserId: 'browser-1',
      browserName: 'Chrome on Mac',
      isWhole: true,
    });
  });

  it('finds the folder again after it was renamed', async () => {
    const { drive, service, connect } = setUp();
    await connect();
    await service.upload(await buildUpload());
    const folder = drive
      .visible()
      .find(({ mimeType }) => mimeType.includes('folder'));
    if (folder !== undefined) folder.name = 'Thesis';
    expect((await service.upload(await buildUpload())).isNewFolder).toBe(false);
  });

  it('makes a new folder when the old one was thrown away', async () => {
    const { drive, service, connect } = setUp();
    await connect();
    await service.upload(await buildUpload());
    for (const file of drive.files.values()) {
      if (file.mimeType.includes('folder')) file.trashed = true;
    }
    expect((await service.upload(await buildUpload())).isNewFolder).toBe(true);
    expect(await service.list()).toHaveLength(1);
  });

  it('sends a large file in pieces', async () => {
    const setup = setUp();
    await setup.connect();
    const upload = await buildUpload(DRIVE_CHUNK_BYTES * 2 + 100);
    const progress: number[] = [];
    await setup.service.upload(upload, (sent) => progress.push(sent));
    expect(progress).toEqual([
      DRIVE_CHUNK_BYTES,
      DRIVE_CHUNK_BYTES * 2,
      DRIVE_CHUNK_BYTES * 2 + 100,
    ]);
    await expectSameBytes(backups(setup)[0].bytes, upload.zip);
  });

  it('goes on where the connection was lost', async () => {
    const setup = setUp();
    const { drive, service, connect } = setup;
    await connect();
    const upload = await buildUpload(DRIVE_CHUNK_BYTES * 2 + 100);
    let pieces = 0;
    // The second piece never leaves.
    drive.interferences.push((request) => {
      if (!isPiece(request)) return undefined;
      pieces += 1;
      return pieces === 2 ? 'LOST' : undefined;
    });
    await service.upload(upload);
    const ranges = drive.requests
      .filter(({ method }) => method === 'PUT')
      .map(({ headers }) => headers['content-range'].split('/')[0]);
    expect(ranges).toEqual([
      `bytes 0-${DRIVE_CHUNK_BYTES - 1}`,
      `bytes ${DRIVE_CHUNK_BYTES}-${DRIVE_CHUNK_BYTES * 2 - 1}`,
      'bytes *',
      `bytes ${DRIVE_CHUNK_BYTES}-${DRIVE_CHUNK_BYTES * 2 - 1}`,
      `bytes ${DRIVE_CHUNK_BYTES * 2}-${DRIVE_CHUNK_BYTES * 2 + 99}`,
    ]);
    expect(backups(setup)).toHaveLength(1);
    await expectSameBytes(backups(setup)[0].bytes, upload.zip);
  });

  it('stops while offline and carries on with the rest later', async () => {
    const setup = setUp();
    const { drive, network, service, connect } = setup;
    await connect();
    const upload = await buildUpload(DRIVE_CHUNK_BYTES * 2 + 100);
    let pieces = 0;
    drive.interferences.push((request) => {
      if (!isPiece(request)) return undefined;
      pieces += 1;
      if (pieces === 2) network.setOnline(false);
      return pieces === 2 ? 'LOST' : undefined;
    });
    await expectCode(service.upload(upload), 'OFFLINE');
    expect(upload.sentBytes).toBe(DRIVE_CHUNK_BYTES);
    expect(backups(setup)).toHaveLength(0);
    network.setOnline(true);
    drive.requests.length = 0;
    await service.upload(upload);
    expect(
      drive.requests.filter(isPiece).map(({ body }) => body.length),
    ).toEqual([DRIVE_CHUNK_BYTES, 100]);
    await expectSameBytes(backups(setup)[0].bytes, upload.zip);
  });

  it('does not send a file twice when only the last answer was lost', async () => {
    const setup = setUp();
    await setup.connect();
    setup.drive.interferences.push(when(isPiece, 'LOST_ANSWER'));
    await setup.service.upload(await buildUpload());
    expect(backups(setup)).toHaveLength(1);
    expect(setup.drive.requests.filter(isPiece)).toHaveLength(1);
  });

  it('starts over when Drive has forgotten the upload', async () => {
    const setup = setUp();
    const { drive, service, connect } = setup;
    await connect();
    drive.interferences.push((request) => {
      if (!isPiece(request)) return undefined;
      drive.sessions.clear();
      return { status: 404, body: 'Not Found' };
    });
    await service.upload(await buildUpload());
    expect(backups(setup)).toHaveLength(1);
  });

  it('waits longer each time while Drive is busy, then gives up', async () => {
    const setup = setUp();
    const { drive, waits, service, connect } = setup;
    await connect();
    drive.interferences.push(
      when(isPiece, { status: 503 }),
      when(
        ({ url }) => url.includes('generateIds'),
        refusal(403, 'rateLimitExceeded'),
      ),
    );
    await service.upload(await buildUpload());
    expect(backups(setup)).toHaveLength(1);
    expect(waits).toHaveLength(2);

    waits.length = 0;
    drive.interferences.push(
      ...Array.from({ length: 5 }, () => () => ({ status: 500 })),
    );
    await expectCode(service.list(), 'BUSY');
    expect(waits.map((time) => Math.floor(time / 1000))).toEqual([1, 2, 4, 8]);
  });

  it('gets there without the answers in between', async () => {
    const setup = setUp();
    await setup.connect();
    const upload = await buildUpload(DRIVE_CHUNK_BYTES + 100);
    // As if the browser were not allowed to see how much has arrived.
    setup.drive.interferences.push(when(isPiece, { status: 308 }));
    await setup.service.upload(upload);
    await expectSameBytes(backups(setup)[0].bytes, upload.zip);
  });

  it.each([
    [refusal(403, 'storageQuotaExceeded'), 'CLOUD_FULL'],
    [refusal(403, 'domainPolicy'), 'BLOCKED_BY_ADMINISTRATOR'],
    [refusal(403, 'insufficientPermissions'), 'PERMISSION_INCOMPLETE'],
    [refusal(404, 'notFound'), 'MISSING'],
    [refusal(400, 'badRequest'), 'UNEXPECTED'],
  ] as const)('explains a refusal: %#', async (response, code) => {
    const setup = setUp();
    await setup.connect();
    setup.drive.interferences.push(
      when(({ url }) => url.includes('uploadType=resumable'), response),
    );
    await expectCode(setup.service.upload(await buildUpload()), code);
    expect(backups(setup)).toHaveLength(0);
  });

  it('does not call a file saved that arrived changed', async () => {
    const setup = setUp();
    const { drive, service, connect } = setup;
    await connect();
    const upload = await buildUpload();
    const spoil = (
      change: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>,
    ) =>
      drive.interferences.push((request) => {
        if (!request.url.includes('fields=id%2Cname%2Csize')) return undefined;
        const file = backups(setup).find(({ name }) => name === upload.name);
        if (file === undefined || request.url.includes('q=')) return undefined;
        file.bytes = change(file.bytes);
        return { status: 503 };
      });
    spoil((bytes) => bytes.map((byte, index) => (index === 500 ? 0 : byte)));
    await expectCode(service.upload(upload), 'NOT_WHOLE');
    expect((await service.list())[0].isWhole).toBe(false);
    // The next try is a new file, not a second half of this one.
    expect(upload.fileId).toBeUndefined();
    await service.upload(upload);
    expect((await service.list()).map(({ isWhole }) => isWhole)).toEqual([
      true,
      false,
    ]);
  });

  it('checks the file itself when Drive gives no fingerprint', async () => {
    const setup = setUp();
    const { drive, service, connect } = setup;
    await connect();
    const upload = await buildUpload();
    const withoutFingerprint = (request: FakeRequest) =>
      request.url.includes(`/files/${upload.fileId}?fields`)
        ? {
            status: 200,
            body: { id: upload.fileId, name: upload.name, size: '1000' },
          }
        : undefined;
    drive.interferences.push(
      withoutFingerprint,
      withoutFingerprint,
      withoutFingerprint,
    );
    await service.upload(upload);
    expect(drive.requests.some(({ url }) => url.includes('alt=media'))).toBe(
      true,
    );
  });
});

describe('fetching a backup', () => {
  it('lists every page', async () => {
    const { drive, service, connect } = setUp();
    await connect();
    for (let index = 0; index < 5; index += 1) {
      await service.upload(await buildUpload(100 + index));
    }
    drive.setPageSize(2);
    expect((await service.list()).map(({ size }) => size)).toEqual([
      104, 103, 102, 101, 100,
    ]);
  });

  it('refuses a file that is not the one that was saved', async () => {
    const setup = setUp();
    const { service, connect } = setup;
    await connect();
    const upload = await buildUpload();
    await service.upload(upload);
    const [file] = await service.list();
    await expectSameBytes(
      await blobBytes(await service.download(file)),
      upload.zip,
    );
    backups(setup)[0].bytes = new Uint8Array(1000);
    await expectCode(service.download(file), 'NOT_WHOLE');
    backups(setup)[0].trashed = true;
    setup.drive.files.clear();
    await expectCode(service.download(file), 'MISSING');
  });
});
