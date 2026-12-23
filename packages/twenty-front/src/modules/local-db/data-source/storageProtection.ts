export type StorageProtection = {
  // Null where the browser does not say.
  isPersisted: boolean | null;
  freeBytes: number | null;
};

const LOW_SPACE_BYTES = 100 * 1024 * 1024;

const getStorage = (): StorageManager | undefined =>
  typeof navigator === 'undefined' ? undefined : navigator.storage;

export const readStorageProtection = async (): Promise<StorageProtection> => {
  const storage = getStorage();
  const [isPersisted, estimate] = await Promise.all([
    storage?.persisted?.().catch(() => null) ?? null,
    storage?.estimate?.().catch(() => null) ?? null,
  ]);
  const { quota, usage } = estimate ?? {};
  return {
    isPersisted,
    freeBytes:
      quota === undefined || usage === undefined
        ? null
        : Math.max(0, quota - usage),
  };
};

// Asks the browser not to clear this site's data when the disk fills up. Some
// browsers put the question to the person, others decide by themselves.
export const requestPersistentStorage = async (): Promise<boolean | null> => {
  const storage = getStorage();
  if (storage?.persist === undefined) return null;
  try {
    return (await storage.persisted()) || (await storage.persist());
  } catch {
    return null;
  }
};

export const isStorageLow = ({ freeBytes }: StorageProtection): boolean =>
  freeBytes !== null && freeBytes < LOW_SPACE_BYTES;

export const formatFreeSpace = (freeBytes: number): string => {
  const megabytes = freeBytes / (1024 * 1024);
  return megabytes < 1024
    ? `${Math.round(megabytes)} MB`
    : `${(megabytes / 1024).toFixed(1)} GB`;
};
