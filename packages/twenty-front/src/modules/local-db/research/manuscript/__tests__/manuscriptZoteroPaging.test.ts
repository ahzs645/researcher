import {
  fetchZoteroCollections,
  fetchZoteroReferences,
  ZoteroRequestError,
  type ZoteroConfig,
} from '@/local-db/research/manuscript/manuscriptZoteroImport';

const config: ZoteroConfig = {
  apiKey: 'key',
  libraryType: 'users',
  libraryId: '42',
};

type Answer = { status?: number; body?: unknown; headers?: object };

// Stands in for the service: no test talks to Zotero itself.
const library = (answer: (url: URL) => Answer) => {
  const urls: URL[] = [];
  const request = jest.fn(async (address: string) => {
    const url = new URL(address);
    urls.push(url);
    const { status = 200, body = [], headers = {} } = answer(url);
    return {
      ok: status < 400,
      status,
      headers: new Headers(headers as Record<string, string>),
      json: async () => body,
    } as Response;
  });
  return { urls, request };
};

const items = (count: number, start: number, limit: number) =>
  Array.from(
    { length: Math.max(0, Math.min(limit, count - start)) },
    (_, i) => ({
      id: `item-${start + i}`,
      type: 'article-journal',
      title: `Paper ${start + i}`,
    }),
  );

const page = (url: URL) => ({
  start: Number(url.searchParams.get('start')),
  limit: Number(url.searchParams.get('limit')),
});

describe('Zotero paging', () => {
  it('reads past the first hundred references', async () => {
    const { request, urls } = library((url) => ({
      body: { items: items(250, page(url).start, page(url).limit) },
      headers: { 'Total-Results': '250' },
    }));
    const progress: number[] = [];

    const drafts = await fetchZoteroReferences(config, {
      request,
      onProgress: (count) => progress.push(count),
    });

    expect(drafts).toHaveLength(250);
    expect(new Set(drafts.map(({ citationKey }) => citationKey)).size).toBe(
      250,
    );
    expect(urls.map((url) => page(url).start)).toEqual([0, 100, 200]);
    expect(progress).toEqual([100, 200, 250]);
  });

  it('goes on to an empty page when the total cannot be read', async () => {
    const { request } = library((url) => ({
      body: { items: items(200, page(url).start, page(url).limit) },
    }));

    await expect(
      fetchZoteroReferences(config, { request }),
    ).resolves.toHaveLength(200);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('reads one collection', async () => {
    const { request, urls } = library((url) => ({
      body: { items: items(3, page(url).start, page(url).limit) },
      headers: { 'Total-Results': '3' },
    }));

    await fetchZoteroReferences(config, { request, collectionKey: 'ABCD' });

    expect(urls[0].pathname).toBe('/api/users/42/collections/ABCD/items');
  });

  it('returns nothing rather than half a library', async () => {
    const { request } = library((url) =>
      page(url).start === 0
        ? {
            body: { items: items(250, 0, 100) },
            headers: { 'Total-Results': '250' },
          }
        : { status: 500 },
    );

    await expect(fetchZoteroReferences(config, { request })).rejects.toEqual(
      new ZoteroRequestError(500),
    );
  });

  it('waits when the service asks for it', async () => {
    let isFirst = true;
    const { request } = library((url) => {
      if (isFirst) {
        isFirst = false;
        return { status: 429, headers: { 'Retry-After': '2' } };
      }
      return {
        body: { items: items(1, page(url).start, 100) },
        headers: { 'Total-Results': '1' },
      };
    });
    const wait = jest.fn(async () => {});

    await expect(
      fetchZoteroReferences(config, { request, wait }),
    ).resolves.toHaveLength(1);
    expect(wait).toHaveBeenCalledWith(2000);
  });

  it('lists every collection under its parents', async () => {
    const collections = [
      { key: 'C', data: { name: 'Filters', parentCollection: 'B' } },
      { key: 'A', data: { name: 'Zeta', parentCollection: false } },
      {
        key: 'B',
        data: { name: 'Aerosol', parentCollection: false },
        meta: { numItems: 12 },
      },
    ];
    const { request } = library((url) => ({
      body: page(url).start === 0 ? collections : [],
    }));

    await expect(fetchZoteroCollections(config, { request })).resolves.toEqual([
      { key: 'B', name: 'Aerosol', itemCount: 12 },
      { key: 'C', name: 'Aerosol / Filters' },
      { key: 'A', name: 'Zeta' },
    ]);
  });
});
