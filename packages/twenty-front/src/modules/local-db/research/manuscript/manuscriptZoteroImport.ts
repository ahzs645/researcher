import {
  cslItemToReferenceDraft,
  type ReferenceDraft,
} from './manuscriptReferenceImport';

// Zotero Web API import. Pulls a user's (or group's) library as CSL JSON and
// normalizes it through the same `cslItemToReferenceDraft` adapter the paste /
// DOI paths use — so a Zotero reference is indistinguishable downstream.
//
// CORS note (the reason for the www.zotero.org host): api.zotero.org does not
// send CORS headers, so a browser fetch to it is blocked. www.zotero.org/api is
// the equivalent endpoint the Zotero site itself uses and is reachable from the
// browser. Auth is passed as the `key` query param (a "simple" GET — no custom
// header — so there's no CORS preflight to fail). A connector-runner proxy is
// the fallback if a future Zotero change tightens this.

export type ZoteroLibraryType = 'users' | 'groups';

export type ZoteroConfig = {
  apiKey: string;
  libraryType: ZoteroLibraryType;
  libraryId: string;
};

const ZOTERO_API_BASE = 'https://www.zotero.org/api';

const ZOTERO_PAGE_SIZE = 100;
// Far beyond any real library: stops a service that never runs out of pages.
const ZOTERO_MAXIMUM_PAGES = 1000;
const ZOTERO_ATTEMPTS = 4;
const ZOTERO_LONGEST_WAIT_SECONDS = 60;

const zoteroUrl = (
  config: ZoteroConfig,
  path: string,
  query: string,
  start: number,
  limit: number,
): string => {
  const id = encodeURIComponent(config.libraryId.trim());
  const key = encodeURIComponent(config.apiKey.trim());
  return `${ZOTERO_API_BASE}/${config.libraryType}/${id}/${path}?${query}limit=${limit}&start=${start}&key=${key}`;
};

export const zoteroItemsUrl = (
  config: ZoteroConfig,
  start = 0,
  limit = ZOTERO_PAGE_SIZE,
  collectionKey = '',
): string =>
  zoteroUrl(
    config,
    collectionKey.length > 0
      ? `collections/${encodeURIComponent(collectionKey)}/items`
      : 'items',
    'format=csljson&itemType=-attachment%20||%20note&',
    start,
    limit,
  );

// Zotero's csljson export returns `{ items: [...] }`; some endpoints return a
// bare array. Handle both, and skip notes/attachments that slipped through.
const zoteroResponseItems = (data: unknown): unknown[] =>
  Array.isArray(data)
    ? data
    : data !== null &&
        typeof data === 'object' &&
        Array.isArray((data as { items?: unknown[] }).items)
      ? ((data as { items: unknown[] }).items ?? [])
      : [];

export const parseZoteroCslResponse = (data: unknown): ReferenceDraft[] =>
  zoteroResponseItems(data)
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .filter((item) => item.type !== 'note' && item.type !== 'attachment')
    .map(cslItemToReferenceDraft);

export const isZoteroConfigComplete = (config: ZoteroConfig): boolean =>
  config.apiKey.trim().length > 0 && config.libraryId.trim().length > 0;

export class ZoteroRequestError extends Error {
  constructor(readonly status: number) {
    super(`Zotero answered ${status}`);
  }
}

type ZoteroRequestOptions = {
  request?: (url: string) => Promise<Response>;
  wait?: (milliseconds: number) => Promise<void>;
};

const waitFor = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const requestZotero = async (
  url: string,
  {
    request = (address) => fetch(address),
    wait = waitFor,
  }: ZoteroRequestOptions,
): Promise<Response> => {
  for (let attempt = 1; ; attempt += 1) {
    const response = await request(url);
    if (response.ok) return response;
    const isBusy = response.status === 429 || response.status === 503;
    if (!isBusy || attempt >= ZOTERO_ATTEMPTS) {
      throw new ZoteroRequestError(response.status);
    }
    const seconds = Number(response.headers.get('Retry-After') ?? '');
    await wait(
      Math.min(
        seconds > 0 ? seconds : 2 ** attempt,
        ZOTERO_LONGEST_WAIT_SECONDS,
      ) * 1000,
    );
  }
};

// Zotero answers at most a hundred records at a time. Any page that fails
// fails the whole read: half a library would look like a complete one.
const readZoteroPages = async (
  pageUrl: (start: number) => string,
  options: ZoteroRequestOptions,
  onPage: (items: unknown[]) => void,
): Promise<void> => {
  for (let pageIndex = 0; pageIndex < ZOTERO_MAXIMUM_PAGES; pageIndex += 1) {
    const start = pageIndex * ZOTERO_PAGE_SIZE;
    const response = await requestZotero(pageUrl(start), options);
    const items = zoteroResponseItems(await response.json());
    if (items.length === 0) return;
    onPage(items);
    // The browser hides this header unless the service exposes it; the empty
    // page after the last one ends the read then.
    const total = Number(response.headers.get('Total-Results') ?? '');
    if (total > 0 && start + ZOTERO_PAGE_SIZE >= total) return;
  }
};

export const fetchZoteroReferences = async (
  config: ZoteroConfig,
  {
    collectionKey,
    onProgress,
    ...options
  }: ZoteroRequestOptions & {
    collectionKey?: string;
    onProgress?: (count: number) => void;
  } = {},
): Promise<ReferenceDraft[]> => {
  const drafts: ReferenceDraft[] = [];
  await readZoteroPages(
    (start) => zoteroItemsUrl(config, start, ZOTERO_PAGE_SIZE, collectionKey),
    options,
    (items) => {
      drafts.push(...parseZoteroCslResponse(items));
      onProgress?.(drafts.length);
    },
  );
  return drafts;
};

export type ZoteroCollection = {
  key: string;
  // With its parents: "Aerosol / Filters".
  name: string;
  itemCount?: number;
};

type ZoteroCollectionRecord = {
  key: string;
  data?: { name?: unknown; parentCollection?: unknown };
  meta?: { numItems?: unknown };
};

const isZoteroCollectionRecord = (
  item: unknown,
): item is ZoteroCollectionRecord =>
  typeof item === 'object' &&
  item !== null &&
  typeof (item as { key?: unknown }).key === 'string';

export const fetchZoteroCollections = async (
  config: ZoteroConfig,
  options: ZoteroRequestOptions = {},
): Promise<ZoteroCollection[]> => {
  const records = new Map<string, ZoteroCollectionRecord>();
  await readZoteroPages(
    (start) => zoteroUrl(config, 'collections', '', start, ZOTERO_PAGE_SIZE),
    options,
    (items) => {
      for (const item of items) {
        if (isZoteroCollectionRecord(item)) records.set(item.key, item);
      }
    },
  );
  const pathOf = (record: ZoteroCollectionRecord): string => {
    const names: string[] = [];
    const visited = new Set<string>();
    let current: ZoteroCollectionRecord | undefined = record;
    while (current !== undefined && !visited.has(current.key)) {
      visited.add(current.key);
      names.unshift(String(current.data?.name ?? 'Untitled collection'));
      current = records.get(String(current.data?.parentCollection ?? ''));
    }
    return names.join(' / ');
  };
  return [...records.values()]
    .map((record) => ({
      key: record.key,
      name: pathOf(record),
      ...(typeof record.meta?.numItems === 'number'
        ? { itemCount: record.meta.numItems }
        : {}),
    }))
    .sort((first, second) => first.name.localeCompare(second.name));
};
