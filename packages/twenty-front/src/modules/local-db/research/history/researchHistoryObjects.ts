import { type DataSourceRecord } from 'twenty-shared/data-source';

import { ResearchHistoryError } from './researchHistoryErrors';
import { canonicalJson, hashBytes, hashText } from './researchHistoryHash';
import {
  type ContentHash,
  type StoredAssetReference,
  type StoredObject,
} from './researchHistoryTypes';

// Bookkeeping that changes without the paper changing. A restored record keeps
// the values it has in the workspace, or gets fresh ones.
export const FIELDS_OUTSIDE_HISTORY = [
  'updatedAt',
  'updatedBy',
  'deletedAt',
  'position',
  'workspaceId',
] as const;

const BASE64_DATA_URL = /^data:([^,]*);base64,/;
const BASE64_CHUNK_BYTES = 0x8000;

export const encodeBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let start = 0; start < bytes.length; start += BASE64_CHUNK_BYTES) {
    binary += String.fromCharCode(
      ...bytes.subarray(start, start + BASE64_CHUNK_BYTES),
    );
  }
  return btoa(binary);
};

// Null for text that encoding the bytes again would not give back exactly.
// Such a value stays in the record as it is.
const decodeBase64 = (base64: string): Uint8Array | null => {
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    return null;
  }
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  if ((base64.length / 4) * 3 - padding !== binary.length) return null;
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  const lastGroupStart = Math.max(0, Math.ceil(bytes.length / 3) * 3 - 3);
  return encodeBase64(bytes.subarray(lastGroupStart)) === base64.slice(-4)
    ? bytes
    : null;
};

const isStoredAssetReference = (
  value: unknown,
): value is StoredAssetReference =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as StoredAssetReference).$asset === 'string' &&
  typeof (value as StoredAssetReference).mimeType === 'string';

export type SplitRecord = {
  hash: ContentHash;
  // The record's own object first, then the images taken out of it.
  objects: StoredObject[];
};

export const splitRecord = async (
  record: DataSourceRecord,
): Promise<SplitRecord> => {
  const assets: StoredObject[] = [];

  const takeOutAssets = async (value: unknown): Promise<unknown> => {
    if (typeof value === 'string') {
      const header = BASE64_DATA_URL.exec(value);
      if (header === null) return value;
      const bytes = decodeBase64(value.slice(header[0].length));
      if (bytes === null || bytes.length === 0) return value;
      const hash = await hashBytes(bytes);
      const mimeType = header[1];
      assets.push({ kind: 'ASSET', hash, mimeType, bytes });
      return { $asset: hash, mimeType } satisfies StoredAssetReference;
    }
    if (Array.isArray(value)) return Promise.all(value.map(takeOutAssets));
    if (typeof value !== 'object' || value === null) return value;
    if (isStoredAssetReference(value)) {
      throw new ResearchHistoryError(
        'DAMAGED',
        `Record ${record.id} already holds a history link instead of an image.`,
      );
    }
    return Object.fromEntries(
      await Promise.all(
        Object.entries(value).map(async ([key, item]) => [
          key,
          await takeOutAssets(item),
        ]),
      ),
    );
  };

  const content = Object.fromEntries(
    Object.entries(record).filter(
      ([key]) => !(FIELDS_OUTSIDE_HISTORY as readonly string[]).includes(key),
    ),
  );
  const json = canonicalJson(await takeOutAssets(content));
  const hash = await hashText(json);
  return { hash, objects: [{ kind: 'RECORD', hash, json }, ...assets] };
};

export const listAssetHashes = (json: string): ContentHash[] => {
  const hashes = new Set<ContentHash>();
  const visit = (value: unknown) => {
    if (typeof value !== 'object' || value === null) return;
    if (isStoredAssetReference(value)) {
      hashes.add(value.$asset);
      return;
    }
    Object.values(value).forEach(visit);
  };
  visit(JSON.parse(json));
  return [...hashes];
};

export const verifyStoredObject = async (
  storedObject: StoredObject,
): Promise<void> => {
  const hash =
    storedObject.kind === 'RECORD'
      ? await hashText(storedObject.json)
      : await hashBytes(storedObject.bytes);
  if (hash !== storedObject.hash) {
    throw new ResearchHistoryError(
      'DAMAGED',
      'A stored part of this history does not match its fingerprint, so it was not used.',
    );
  }
};

// Puts a stored record back together, checking every part on the way.
export const joinRecord = async (
  hash: ContentHash,
  getObject: (hash: ContentHash) => Promise<StoredObject | undefined>,
): Promise<DataSourceRecord> => {
  const readObject = async <TKind extends StoredObject['kind']>(
    objectHash: ContentHash,
    kind: TKind,
  ): Promise<Extract<StoredObject, { kind: TKind }>> => {
    const storedObject = await getObject(objectHash);
    if (storedObject?.kind !== kind || storedObject.hash !== objectHash) {
      throw new ResearchHistoryError(
        'DAMAGED',
        'Part of this save point is missing from the history.',
      );
    }
    await verifyStoredObject(storedObject);
    return storedObject as Extract<StoredObject, { kind: TKind }>;
  };

  const putBackAssets = async (value: unknown): Promise<unknown> => {
    if (typeof value !== 'object' || value === null) return value;
    if (Array.isArray(value)) return Promise.all(value.map(putBackAssets));
    if (isStoredAssetReference(value)) {
      const asset = await readObject(value.$asset, 'ASSET');
      return `data:${value.mimeType};base64,${encodeBase64(asset.bytes)}`;
    }
    return Object.fromEntries(
      await Promise.all(
        Object.entries(value).map(async ([key, item]) => [
          key,
          await putBackAssets(item),
        ]),
      ),
    );
  };

  const record = await readObject(hash, 'RECORD');
  return (await putBackAssets(JSON.parse(record.json))) as DataSourceRecord;
};
