import {
  formatFreeSpace,
  isStorageLow,
  readStorageProtection,
  requestPersistentStorage,
} from '@/local-db/data-source/storageProtection';

const withStorage = (storage: Partial<StorageManager> | undefined) =>
  Object.defineProperty(navigator, 'storage', {
    configurable: true,
    value: storage,
  });

const MEGABYTE = 1024 * 1024;

describe('storageProtection', () => {
  afterEach(() => withStorage(undefined));

  it('copes with a browser that says nothing', async () => {
    withStorage(undefined);
    expect(await readStorageProtection()).toEqual({
      isPersisted: null,
      freeBytes: null,
    });
    expect(await requestPersistentStorage()).toBeNull();
  });

  it('asks only while the papers are not protected yet', async () => {
    const persist = jest.fn(async () => true);
    withStorage({ persisted: async () => false, persist });
    expect(await requestPersistentStorage()).toBe(true);
    withStorage({ persisted: async () => true, persist });
    expect(await requestPersistentStorage()).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('notices when little space is left', async () => {
    withStorage({
      persisted: async () => false,
      estimate: async () => ({ quota: 500 * MEGABYTE, usage: 460 * MEGABYTE }),
    });
    const protection = await readStorageProtection();
    expect(isStorageLow(protection)).toBe(true);
    expect(formatFreeSpace(protection.freeBytes ?? 0)).toBe('40 MB');
    expect(isStorageLow({ isPersisted: true, freeBytes: null })).toBe(false);
  });
});
