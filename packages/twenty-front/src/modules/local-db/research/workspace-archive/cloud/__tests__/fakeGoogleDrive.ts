import { createHash } from 'crypto';

// Google Drive as its documentation describes it, as far as this app uses it.
// It answers plain requests, so a test can call it in place of `fetch`, and a
// small server can put it in front of a real browser.
//
// Followed here: the pages on uploads, errors, searching, custom properties,
// trash and downloads under
// https://developers.google.com/workspace/drive/api/guides

export type FakeRequest = {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: Uint8Array;
};
export type FakeResponse = {
  status: number;
  headers?: Record<string, string>;
  body?: unknown;
};

export type FakeFile = {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  description?: string;
  appProperties: Record<string, string>;
  createdTime: string;
  trashed: boolean;
  bytes: Uint8Array<ArrayBuffer>;
};

type Session = {
  metadata: Partial<FakeFile> & { id: string; name: string };
  total: number;
  received: Uint8Array<ArrayBuffer>;
  isDone: boolean;
};

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const CHUNK_UNIT = 256 * 1024;

const driveError = (
  status: number,
  reason: string,
  message = reason,
): FakeResponse => ({
  status,
  body: {
    error: { code: status, message, errors: [{ domain: 'global', reason }] },
  },
});

const joined = (
  first: Uint8Array,
  second: Uint8Array,
): Uint8Array<ArrayBuffer> => {
  const result = new Uint8Array(first.length + second.length);
  result.set(first);
  result.set(second, first.length);
  return result;
};

export type FakeGoogleDrive = ReturnType<typeof createFakeGoogleDrive>;

export const createFakeGoogleDrive = ({
  clock = () => new Date(),
}: { clock?: () => Date } = {}) => {
  const files = new Map<string, FakeFile>();
  const sessions = new Map<string, Session>();
  const tokens = new Map<string, { expiresAt: number }>();
  const requests: FakeRequest[] = [];
  // Tests put functions here to spoil the next request that matches. Returning
  // 'LOST' drops the connection: before the request is carried out or, with
  // 'LOST_ANSWER', after it.
  const interferences: ((
    request: FakeRequest,
  ) => FakeResponse | 'LOST' | 'LOST_ANSWER' | undefined)[] = [];
  let counter = 0;
  let quotaBytes = Number.POSITIVE_INFINITY;
  const nextId = (prefix: string) => {
    counter += 1;
    return `${prefix}${String(counter).padStart(6, '0')}`;
  };

  // Trashing a folder trashes what is in it.
  const isTrashed = (file: FakeFile): boolean =>
    file.trashed ||
    file.parents.some((parentId) => {
      const parent = files.get(parentId);
      return parent !== undefined && isTrashed(parent);
    });

  const describe = (file: FakeFile, fields: string) => {
    const all: Record<string, unknown> = {
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      parents: file.parents,
      createdTime: file.createdTime,
      trashed: isTrashed(file),
      appProperties: file.appProperties,
      ...(file.mimeType.startsWith('application/vnd.google-apps')
        ? {}
        : {
            size: String(file.bytes.length),
            sha256Checksum: createHash('sha256')
              .update(file.bytes)
              .digest('hex'),
          }),
    };
    return Object.fromEntries(
      fields
        .split(',')
        .flatMap((field) =>
          all[field] === undefined ? [] : [[field, all[field]]],
        ),
    );
  };

  const addFile = (
    metadata: Partial<FakeFile> & { name: string },
    bytes = new Uint8Array(),
  ): FakeFile => {
    const file: FakeFile = {
      id: metadata.id ?? nextId('file'),
      name: metadata.name,
      mimeType: metadata.mimeType ?? 'application/octet-stream',
      parents: metadata.parents ?? ['root'],
      description: metadata.description,
      appProperties: metadata.appProperties ?? {},
      createdTime: metadata.createdTime ?? clock().toISOString(),
      trashed: false,
      bytes,
    };
    files.set(file.id, file);
    return file;
  };

  const checkMetadata = (
    metadata: Partial<FakeFile>,
  ): FakeResponse | undefined => {
    const properties = Object.entries(metadata.appProperties ?? {});
    if (
      properties.length > 30 ||
      properties.some(
        ([key, value]) => new TextEncoder().encode(key + value).length > 124,
      )
    ) {
      return driveError(400, 'badRequest');
    }
    const missing = (metadata.parents ?? []).find(
      (parentId) => parentId !== 'root' && !files.has(parentId),
    );
    if (missing !== undefined) return driveError(404, 'notFound');
    return metadata.id !== undefined && files.has(metadata.id)
      ? driveError(409, 'fileIdInUse')
      : undefined;
  };

  const usedBytes = () =>
    [...files.values()].reduce((sum, { bytes }) => sum + bytes.length, 0);

  const search = (query: URLSearchParams): FakeResponse => {
    const q = query.get('q') ?? '';
    const property = q.match(
      /appProperties has \{ key='([^']*)' and value='([^']*)' \}/,
    );
    const found = [...files.values()]
      .filter(
        (file) =>
          (property === null ||
            file.appProperties[property[1]] === property[2]) &&
          (!q.includes('trashed = false') || !isTrashed(file)),
      )
      .sort((first, second) =>
        second.createdTime.localeCompare(first.createdTime),
      );
    const start = Number(query.get('pageToken') ?? 0);
    const end =
      start + Math.min(Number(query.get('pageSize') ?? 100), pageSize);
    const fields = query.get('fields')?.match(/files\(([^)]*)\)/)?.[1] ?? 'id';
    return {
      status: 200,
      body: {
        files: found.slice(start, end).map((file) => describe(file, fields)),
        ...(end < found.length ? { nextPageToken: String(end) } : {}),
      },
    };
  };
  let pageSize = 1000;

  const startSession = ({ headers, body }: FakeRequest): FakeResponse => {
    const metadata = JSON.parse(new TextDecoder().decode(body));
    const problem = checkMetadata(metadata);
    if (problem !== undefined) return problem;
    const total = Number(headers['x-upload-content-length']);
    if (usedBytes() + total > quotaBytes) {
      return driveError(403, 'storageQuotaExceeded');
    }
    const uploadId = nextId('upload');
    sessions.set(uploadId, {
      metadata,
      total,
      received: new Uint8Array(),
      isDone: false,
    });
    return {
      status: 200,
      headers: {
        Location: `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=${uploadId}`,
      },
    };
  };

  const receive = (
    { headers, body }: FakeRequest,
    uploadId: string,
  ): FakeResponse => {
    const session = sessions.get(uploadId);
    if (session === undefined) return { status: 404, body: 'Not Found' };
    const incomplete = (): FakeResponse => ({
      status: 308,
      headers:
        session.received.length === 0
          ? {}
          : { Range: `bytes=0-${session.received.length - 1}` },
    });
    if (session.isDone)
      return { status: 200, body: { id: session.metadata.id } };
    const range = headers['content-range'] ?? '';
    if (/^bytes \*\/\d+$/.test(range)) return incomplete();
    const parts = range.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    if (
      parts === null ||
      Number(parts[3]) !== session.total ||
      Number(parts[2]) - Number(parts[1]) + 1 !== body.length
    ) {
      return driveError(400, 'badRequest');
    }
    const isLast = Number(parts[2]) === session.total - 1;
    if (!isLast && body.length % CHUNK_UNIT !== 0) {
      return driveError(400, 'badRequest');
    }
    // Only bytes that follow on from what is there count.
    if (Number(parts[1]) === session.received.length) {
      session.received = joined(session.received, body);
    }
    if (session.received.length < session.total) return incomplete();
    session.isDone = true;
    addFile(session.metadata, session.received);
    return { status: 200, body: { id: session.metadata.id } };
  };

  const answer = (request: FakeRequest): FakeResponse => {
    const url = new URL(request.url);
    const { searchParams } = url;
    const uploadId = searchParams.get('upload_id');
    if (request.method === 'PUT' && uploadId !== null) {
      return receive(request, uploadId);
    }
    const token = request.headers.authorization?.replace(/^Bearer /, '');
    const grant = token === undefined ? undefined : tokens.get(token);
    if (grant === undefined || clock().getTime() >= grant.expiresAt) {
      return driveError(401, 'authError', 'Invalid Credentials');
    }
    if (
      url.pathname === '/upload/drive/v3/files' &&
      request.method === 'POST'
    ) {
      return startSession(request);
    }
    if (url.pathname === '/drive/v3/about') {
      return searchParams.get('fields') === null
        ? driveError(400, 'required')
        : {
            status: 200,
            body: {
              user: {
                displayName: 'Test Author',
                emailAddress: 'author@example.org',
              },
            },
          };
    }
    if (url.pathname === '/drive/v3/files/generateIds') {
      return { status: 200, body: { ids: [nextId('id')] } };
    }
    if (url.pathname === '/drive/v3/files' && request.method === 'GET') {
      return search(searchParams);
    }
    if (url.pathname === '/drive/v3/files' && request.method === 'POST') {
      const metadata = JSON.parse(new TextDecoder().decode(request.body));
      const problem = checkMetadata(metadata);
      if (problem !== undefined) return problem;
      return { status: 200, body: { id: addFile(metadata).id } };
    }
    const file = files.get(
      decodeURIComponent(url.pathname.replace('/drive/v3/files/', '')),
    );
    if (file === undefined) return driveError(404, 'notFound');
    if (request.method === 'PATCH') {
      Object.assign(file, JSON.parse(new TextDecoder().decode(request.body)));
      return { status: 200, body: { id: file.id } };
    }
    if (searchParams.get('alt') === 'media') {
      return { status: 200, body: file.bytes };
    }
    return {
      status: 200,
      body: describe(file, searchParams.get('fields') ?? 'id,name,mimeType'),
    };
  };

  return {
    files,
    sessions,
    requests,
    interferences,
    addFile,
    isTrashed,
    setQuota: (bytes: number) => {
      quotaBytes = bytes;
    },
    setPageSize: (size: number) => {
      pageSize = size;
    },
    issueToken: (lifetimeInSeconds = 3599) => {
      const token = nextId('ya29.secret-');
      tokens.set(token, {
        expiresAt: clock().getTime() + lifetimeInSeconds * 1000,
      });
      return {
        access_token: token,
        expires_in: lifetimeInSeconds,
        scope: SCOPE,
        token_type: 'Bearer',
      };
    },
    revokeToken: (token: string): boolean => tokens.delete(token),
    revokeEverything: () => tokens.clear(),
    // The backups and folders the author would see.
    visible: () => [...files.values()].filter((file) => !isTrashed(file)),
    handle: (request: FakeRequest): FakeResponse | 'LOST' => {
      requests.push(request);
      for (const [index, interfere] of interferences.entries()) {
        const outcome = interfere(request);
        if (outcome === undefined) continue;
        interferences.splice(index, 1);
        if (outcome === 'LOST_ANSWER') answer(request);
        return typeof outcome === 'string' ? 'LOST' : outcome;
      }
      return answer(request);
    },
  };
};
