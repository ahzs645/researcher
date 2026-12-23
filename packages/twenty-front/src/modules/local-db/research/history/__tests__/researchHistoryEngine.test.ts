import {
  buildPaper,
  MANUSCRIPT_ID,
  openRecordsDatabase,
  PNG_DATA_URL,
  writePaper,
} from './historyTestEnvironment';

import Dexie from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  isStorageFullError,
  ResearchHistoryError,
} from '@/local-db/research/history/researchHistoryErrors';
import {
  canonicalJson,
  hashText,
} from '@/local-db/research/history/researchHistoryHash';
import {
  joinRecord,
  splitRecord,
} from '@/local-db/research/history/researchHistoryObjects';
import { readPaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  createSavePoint,
  hashSavePoint,
  loadSavePointRecords,
  verifySavePoint,
} from '@/local-db/research/history/researchHistorySavePoints';
import { listRemovableSavePoints } from '@/local-db/research/history/researchHistorySummary';
import {
  closeResearchHistoryForReset,
  createResearchHistoryStore,
  getResearchHistoryStore,
  type PersistentResearchHistoryStore,
} from '@/local-db/research/history/researchHistoryStore';
import {
  type SavePoint,
  type SavePointKind,
  type StoredObject,
} from '@/local-db/research/history/researchHistoryTypes';

const STORE_NAME = 'history-test-store';

describe('canonical JSON and hashing', () => {
  it('gives equal content equal text, whatever the key order', () => {
    expect(canonicalJson({ b: 1, a: { d: undefined, c: [2, 1] } })).toBe(
      '{"a":{"c":[2,1]},"b":1}',
    );
    expect(canonicalJson({ a: 1, b: 2 })).toBe(canonicalJson({ b: 2, a: 1 }));
    expect(canonicalJson([2, 1])).not.toBe(canonicalJson([1, 2]));
  });

  it('hashes with SHA-256', async () => {
    expect(await hashText('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('splitting and joining records', () => {
  const roundTrip = async (record: DataSourceRecord) => {
    const { hash, objects } = await splitRecord(record);
    const byHash = new Map(objects.map((item) => [item.hash, item]));
    return {
      objects,
      joined: await joinRecord(hash, async (key) => byHash.get(key)),
    };
  };

  it('takes an embedded image out and puts it back exactly', async () => {
    const { objects, joined } = await roundTrip({
      id: 'figure-1',
      imageUrl: PNG_DATA_URL,
      caption: 'Site map — “café” 地図',
      widthPercent: null,
    });
    expect(objects.map(({ kind }) => kind)).toEqual(['RECORD', 'ASSET']);
    expect((objects[0] as { json: string }).json).not.toContain('base64');
    expect(joined).toEqual({
      id: 'figure-1',
      imageUrl: PNG_DATA_URL,
      caption: 'Site map — “café” 地図',
      widthPercent: null,
    });
  });

  it.each([
    'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E',
    'data:image/svg+xml;charset=utf-8;base64,PHN2Zy8+',
    'data:image/png;base64,not base64 at all!',
    'data:image/png;base64,iVBO Rw==',
    'data:image/png;base64,iVBORx==',
    'data:image/png;base64,iVBORw',
    'data:image/png;base64,',
    'https://example.org/map.png',
  ])('keeps %s exactly', async (imageUrl) => {
    const { joined } = await roundTrip({ id: 'figure-1', imageUrl });
    expect(joined.imageUrl).toBe(imageUrl);
  });

  it('leaves out what changes without the paper changing', async () => {
    const record = { id: 'section-1', name: 'Methods' };
    const first = await splitRecord({
      ...record,
      updatedAt: '2026-01-01',
      position: 1,
    });
    const second = await splitRecord({
      ...record,
      updatedAt: '2026-02-02',
      position: 9,
    });
    expect(first.hash).toBe(second.hash);
  });

  it('handles a 12 MB image', async () => {
    const bytes = new Uint8Array(12 * 1024 * 1024 + 1).map(
      (_, index) => (index * 31) % 256,
    );
    const imageUrl = `data:image/tiff;base64,${Buffer.from(bytes).toString('base64')}`;
    const { objects, joined } = await roundTrip({ id: 'figure-1', imageUrl });
    expect(objects).toHaveLength(2);
    expect(joined.imageUrl === imageUrl).toBe(true);
  });
});

describe('save points', () => {
  let store: PersistentResearchHistoryStore;
  let records: Dexie;

  beforeEach(async () => {
    await Dexie.delete(STORE_NAME);
    await Dexie.delete('history-test-records');
    store = createResearchHistoryStore(STORE_NAME);
    records = openRecordsDatabase();
    await writePaper(records, buildPaper());
  });

  afterEach(() => {
    store.close();
    records.close();
  });

  const save = async (message = 'Saved', kind: SavePointKind = 'MANUAL') =>
    createSavePoint({
      store,
      manuscriptId: MANUSCRIPT_ID,
      paperRecords: await readPaperRecords(records, MANUSCRIPT_ID),
      kind,
      message,
    });

  it('saves the paper and reads it back', async () => {
    const { status, savePoint } = await save('First draft');
    expect(status).toBe('CREATED');
    expect(savePoint.parentIds).toEqual([]);
    expect(await store.getHead(MANUSCRIPT_ID)).toBe(savePoint.id);

    const loaded = await loadSavePointRecords(store, savePoint);
    expect(Object.keys(loaded).sort()).toEqual([
      'figure',
      'journalTemplate',
      'manuscript',
      'manuscriptSection',
      'reference',
    ]);
    expect(loaded.figure[0].imageUrl).toBe(PNG_DATA_URL);
    expect(loaded.manuscript[0].notes).toBe('Ask about figure 2');
  });

  it('leaves out deleted parts and other papers', async () => {
    await records
      .table('manuscriptSection')
      .update('section-2', { deletedAt: '2026-02-02' });
    await records.table('reference').put({
      id: 'reference-elsewhere',
      manuscriptId: 'manuscript-2',
    });
    const { savePoint } = await save();
    expect(Object.keys(savePoint.records.manuscriptSection)).toEqual([
      'section-1',
    ]);
    expect(Object.keys(savePoint.records.reference)).toEqual(['reference-1']);
  });

  it('makes no new save point without a new note when nothing changed', async () => {
    const { savePoint } = await save('Draft');
    await records
      .table('manuscriptSection')
      .update('section-1', { updatedAt: '2027-01-01T00:00:00.000Z' });
    for (const note of ['', 'Draft']) {
      expect(await save(note)).toEqual({ status: 'UNCHANGED', savePoint });
    }
    expect(await save('Exported', 'EXPORT')).toEqual({
      status: 'UNCHANGED',
      savePoint,
    });
    expect(await store.listSavePoints(MANUSCRIPT_ID)).toHaveLength(1);
  });

  it('keeps a new note although nothing changed since the last manual one', async () => {
    const { savePoint: first } = await save('Draft');
    const { status, savePoint } = await save('Sent to co-authors');
    expect(status).toBe('CREATED');
    expect(savePoint).toMatchObject({
      message: 'Sent to co-authors',
      parentIds: [first.id],
      records: first.records,
    });
  });

  it.each(['', 'Sent to co-authors'])(
    'saves by hand on top of an automatic one, note “%s”, and thinning keeps it',
    async (note) => {
      const { savePoint: automatic } = await save('Exported', 'EXPORT');
      const { size: sizeBefore } = await store.getUsage(MANUSCRIPT_ID);
      const { status, savePoint: manual } = await save(note);
      expect(status).toBe('CREATED');
      expect(manual.kind).toBe('MANUAL');
      const { size } = await store.getUsage(MANUSCRIPT_ID);
      // Only the list of what it holds is new, no record and no image.
      expect(size.images).toBe(sizeBefore.images);
      expect(size.records - sizeBefore.records).toBeLessThan(2000);

      for (let index = 0; index < 11; index += 1) {
        await records
          .table('figure')
          .update('figure-1', { caption: `Version ${index}` });
        await save('Exported', 'EXPORT');
      }
      const removable = listRemovableSavePoints(
        await store.listSavePoints(MANUSCRIPT_ID),
        await store.getHead(MANUSCRIPT_ID),
      ).map(({ id }) => id);
      expect(removable).toContain(automatic.id);
      expect(removable).not.toContain(manual.id);
      await store.removeAutomaticSavePoints(removable);
      const loaded = await loadSavePointRecords(store, manual);
      expect(loaded.figure[0].imageUrl).toBe(PNG_DATA_URL);
      expect(
        (await store.listSavePoints(MANUSCRIPT_ID)).find(
          ({ id }) => id === manual.id,
        )?.message,
      ).toBe(note);
    },
  );

  it('stores an unchanged image once and only the changed record', async () => {
    const { savePoint: first } = await save();
    const { size: sizeBefore } = await store.getUsage(MANUSCRIPT_ID);
    await records.table('figure').update('figure-1', { caption: 'New map' });
    const { savePoint: second } = await save();
    const { size } = await store.getUsage(MANUSCRIPT_ID);
    expect(size.images).toBe(sizeBefore.images);
    expect(second.records.manuscriptSection).toEqual(
      first.records.manuscriptSection,
    );
    expect(second.records.figure).not.toEqual(first.records.figure);
    expect(second.parentIds).toEqual([first.id]);
  });

  it('keeps the order when the clock goes back', async () => {
    const paperRecords = await readPaperRecords(records, MANUSCRIPT_ID);
    const { savePoint: first } = await createSavePoint({
      store,
      manuscriptId: MANUSCRIPT_ID,
      paperRecords,
      kind: 'MANUAL',
      message: 'First',
      now: () => new Date('2026-05-02T00:00:00.000Z'),
    });
    const { savePoint: second } = await createSavePoint({
      store,
      manuscriptId: MANUSCRIPT_ID,
      paperRecords: { ...paperRecords, reference: [] },
      kind: 'MANUAL',
      message: 'Second',
      now: () => new Date('2026-05-01T00:00:00.000Z'),
    });
    expect(
      (await store.listSavePoints(MANUSCRIPT_ID)).map(({ id }) => id),
    ).toEqual([second.id, first.id]);
  });

  it('keeps both versions when two tabs save at once', async () => {
    const paperRecords = await readPaperRecords(records, MANUSCRIPT_ID);
    const saveWith = (name: string) =>
      createSavePoint({
        store,
        manuscriptId: MANUSCRIPT_ID,
        paperRecords: {
          ...paperRecords,
          manuscript: [{ ...paperRecords.manuscript[0], name }],
        },
        kind: 'MANUAL',
        message: name,
      });
    await Promise.all([saveWith('One'), saveWith('Two')]);
    const [newest, oldest] = await store.listSavePoints(MANUSCRIPT_ID);
    expect(newest.parentIds).toEqual([oldest.id]);
    expect(await store.getHead(MANUSCRIPT_ID)).toBe(newest.id);
  });

  it('refuses an altered save point', async () => {
    const { savePoint } = await save();
    await expect(
      verifySavePoint({ ...savePoint, message: 'Forged' }),
    ).rejects.toMatchObject({ code: 'DAMAGED' });
    await expect(
      store.putSavePoint({ ...savePoint, createdAt: '2020-01-01T00:00:00Z' }),
    ).rejects.toMatchObject({ code: 'DAMAGED' });
    await expect(
      verifySavePoint({ ...savePoint, schemaVersion: 2 } as never),
    ).rejects.toMatchObject({ code: 'UNKNOWN_FORMAT' });
  });

  it('refuses altered or missing parts', async () => {
    const { savePoint } = await save();
    const sectionHash = savePoint.records.manuscriptSection['section-1'];
    const changed = async (hash: string): Promise<StoredObject | undefined> => {
      const storedObject = await store.getObject(hash);
      return hash === sectionHash && storedObject?.kind === 'RECORD'
        ? {
            ...storedObject,
            json: storedObject.json.replace('far', 'near'),
          }
        : storedObject;
    };
    await expect(
      loadSavePointRecords({ getObject: changed }, savePoint),
    ).rejects.toMatchObject({ code: 'DAMAGED' });
    await expect(
      loadSavePointRecords({ getObject: async () => undefined }, savePoint),
    ).rejects.toMatchObject({ code: 'DAMAGED' });
    await expect(
      store.putObjects([
        { kind: 'RECORD', hash: sectionHash, json: '{"id":"section-1"}' },
      ]),
    ).rejects.toMatchObject({ code: 'DAMAGED' });
  });

  const resign = async (
    savePoint: SavePoint,
    changes: Partial<SavePoint>,
  ): Promise<SavePoint> => {
    const altered = { ...savePoint, ...changes };
    return { ...altered, id: await hashSavePoint(altered) };
  };

  it('refuses unknown parents, objects and records of another paper', async () => {
    const { savePoint } = await save();
    const missing = 'a'.repeat(64);
    await expect(
      store.putSavePoint(await resign(savePoint, { parentIds: [missing] })),
    ).rejects.toMatchObject({ code: 'DAMAGED' });
    await expect(
      store.putSavePoint(
        await resign(savePoint, {
          records: { ...savePoint.records, reference: { x: missing } },
        }),
      ),
    ).rejects.toMatchObject({ code: 'DAMAGED' });

    const foreign = await splitRecord({
      id: 'section-9',
      manuscriptId: 'manuscript-2',
    });
    await store.putObjects(foreign.objects);
    await expect(
      store.putSavePoint(
        await resign(savePoint, {
          records: {
            ...savePoint.records,
            manuscriptSection: { 'section-9': foreign.hash },
          },
        }),
      ),
    ).rejects.toMatchObject({ code: 'DAMAGED' });
    expect(await store.listSavePoints(MANUSCRIPT_ID)).toHaveLength(1);
  });

  it('moves a history to another browser through the shared format', async () => {
    await save('First');
    await records.table('figure').update('figure-1', { caption: 'New map' });
    await save('Second');

    const target = createResearchHistoryStore('history-test-target');
    const points = (await store.listSavePoints(MANUSCRIPT_ID)).reverse();
    for (const savePoint of points) {
      for (const hashesById of Object.values(savePoint.records)) {
        for (const hash of Object.values(hashesById)) {
          const storedObject = await store.getObject(hash);
          const assetHashes = [
            ...(JSON.stringify(storedObject).match(/[0-9a-f]{64}/g) ?? []),
          ];
          const objects = await Promise.all(assetHashes.map(store.getObject));
          await target.putObjects(
            objects.filter((item): item is StoredObject => item !== undefined),
          );
        }
      }
      await target.putSavePoint(savePoint);
    }
    await target.setHead(MANUSCRIPT_ID, points[1].id);
    const loaded = await loadSavePointRecords(target, points[1]);
    expect(loaded.figure[0]).toMatchObject({
      caption: 'New map',
      imageUrl: PNG_DATA_URL,
    });
    expect(await target.listManuscriptIds()).toEqual([MANUSCRIPT_ID]);
    target.close();
    await Dexie.delete('history-test-target');
  });

  it('removes automatic save points only, and keeps the rest readable', async () => {
    const { savePoint: automatic } = await save('Exported', 'EXPORT');
    await records.table('figure').update('figure-1', {
      imageUrl: `data:image/png;base64,${btoa('another image')}`,
    });
    const { savePoint: manual } = await save('Mine');
    await records.table('figure').update('figure-1', { caption: 'Third' });
    const { savePoint: newest } = await save('Exported', 'EXPORT');

    await expect(
      store.removeAutomaticSavePoints([manual.id]),
    ).rejects.toBeInstanceOf(ResearchHistoryError);
    await expect(
      store.removeAutomaticSavePoints([newest.id]),
    ).rejects.toBeInstanceOf(ResearchHistoryError);

    const freed = await store.measureRemoval([automatic.id]);
    const before = await store.getUsage(MANUSCRIPT_ID);
    await store.removeAutomaticSavePoints([automatic.id]);
    const after = await store.getUsage(MANUSCRIPT_ID);
    const total = (usage: typeof before) =>
      usage.totalSize.images + usage.totalSize.records;
    expect(total(before) - total(after)).toBe(freed);
    expect(freed).toBeGreaterThan(0);

    expect(
      (await store.listSavePoints(MANUSCRIPT_ID)).map(({ id }) => id),
    ).toEqual([newest.id, manual.id]);
    await loadSavePointRecords(store, manual);
    await loadSavePointRecords(store, newest);

    // The history still travels: the removed parent is known by name.
    const target = createResearchHistoryStore('history-test-target');
    const manualObjects = await Promise.all(
      (JSON.stringify(manual.records).match(/[0-9a-f]{64}/g) ?? []).map(
        store.getObject,
      ),
    );
    const assets = await Promise.all(
      (JSON.stringify(manualObjects).match(/[0-9a-f]{64}/g) ?? []).map(
        store.getObject,
      ),
    );
    await target.putObjects(
      [...manualObjects, ...assets].filter(
        (item): item is StoredObject => item !== undefined,
      ),
    );
    await expect(target.putSavePoint(manual)).rejects.toMatchObject({
      code: 'DAMAGED',
    });
    await target.putRemovedSavePoints(
      await store.listRemovedSavePoints(MANUSCRIPT_ID),
    );
    await target.putSavePoint(manual);
    target.close();
    await Dexie.delete('history-test-target');
  });
});

describe('the store of each records database', () => {
  it('keeps the histories of two records databases apart', async () => {
    const own = getResearchHistoryStore('history-test-own');
    const demo = getResearchHistoryStore('history-test-demo');
    expect(getResearchHistoryStore('history-test-own')).toBe(own);
    await createSavePoint({
      store: demo,
      manuscriptId: MANUSCRIPT_ID,
      paperRecords: buildPaper(),
      kind: 'MANUAL',
      message: 'Demo',
    });
    expect(await demo.listManuscriptIds()).toEqual([MANUSCRIPT_ID]);
    expect(await own.listManuscriptIds()).toEqual([]);
    closeResearchHistoryForReset();
    await Dexie.delete('history-test-own-history');
    await Dexie.delete('history-test-demo-history');
  });
});

describe('storage errors', () => {
  it('finds a full disk however Dexie wraps it', () => {
    const quota = Object.assign(new Error('x'), { name: 'QuotaExceededError' });
    expect(isStorageFullError(quota)).toBe(true);
    expect(
      isStorageFullError(Object.assign(new Error('Abort'), { inner: quota })),
    ).toBe(true);
    expect(
      isStorageFullError(
        Object.assign(new Error('Bulk'), { failures: [quota] }),
      ),
    ).toBe(true);
    expect(isStorageFullError(new Error('Other'))).toBe(false);
  });
});
