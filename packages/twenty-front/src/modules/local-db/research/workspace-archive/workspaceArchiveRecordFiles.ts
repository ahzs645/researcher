import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  canonicalJson,
  hashText,
} from '@/local-db/research/history/researchHistoryHash';
import { splitRecord } from '@/local-db/research/history/researchHistoryObjects';
import {
  type ContentHash,
  type StoredObject,
} from '@/local-db/research/history/researchHistoryTypes';

import { WorkspaceArchiveError } from './workspaceArchiveFormat';
import {
  ARCHIVE_JSON_FILE_ENDINGS,
  ARCHIVE_TEXT_FILE_ENDINGS,
} from './workspaceArchiveObjects';

// A record as readable files, and back again without losing a character.
//
// Short values stay in the collection's JSON. Prose, tables and equations
// become text files, chart specifications formatted JSON, images image files.
// Inside the JSON, `$file` points at such a file, `$json` holds text that was
// itself JSON, and `$lines` holds a longer text line by line, so that a change
// shows up in a comparison as the line it happened on.

// Changes without the content changing, so it is kept out of the content files.
export const RECORD_DETAIL_FIELDS = [
  'createdAt',
  'createdBy',
  'updatedAt',
  'updatedBy',
  'position',
  'workspaceId',
] as const;

const NEVER_WRITTEN_FIELDS = ['searchVector', '__typename'];

export type ArchiveJson = Record<string, unknown>;
export type ArchiveOutputFile = { path: string; bytes: Uint8Array };

export type EncodedRecord = {
  hash: ContentHash;
  entry: ArchiveJson;
  details: ArchiveJson;
  files: ArchiveOutputFile[];
};

const IMAGE_ENDINGS: Record<string, string> = {
  'image/bmp': '.bmp',
  'image/gif': '.gif',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/svg+xml': '.svg',
  'image/tiff': '.tif',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

export const archiveImageEnding = (mimeType: string): string =>
  IMAGE_ENDINGS[mimeType.split(';')[0].trim().toLowerCase()] ?? '.bin';

const textEncoder = new TextEncoder();
// Keeps a leading byte order mark, which is part of the text.
const textDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export const encodeArchiveText = (text: string): Uint8Array =>
  textEncoder.encode(text);

export const decodeArchiveText = (bytes: Uint8Array, path: string): string => {
  try {
    return textDecoder.decode(bytes);
  } catch {
    throw new WorkspaceArchiveError(
      `${path} is not readable text. Nothing was imported.`,
    );
  }
};

export const formatArchiveJson = (value: unknown): string =>
  `${JSON.stringify(value, null, 2)}\n`;

export const isPlainObject = (
  value: unknown,
): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// A `$` in the record's own keys is doubled, so it never reads as one of ours.
const escapeKey = (key: string): string =>
  key.startsWith('$') ? `$${key}` : key;
const unescapeKey = (key: string): string =>
  key.startsWith('$$') ? key.slice(1) : key;

const survivesAsUtf8 = (text: string): boolean =>
  textDecoder.decode(textEncoder.encode(text)) === text;

// The indentation that turns the parsed value back into exactly this text, or
// null when nothing does.
const jsonSpacing = (
  text: string,
): { value: unknown; spacing: number } | null => {
  if (!/^\s*[[{]/.test(text)) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const spacing = [0, 2].find(
    (candidate) => JSON.stringify(value, null, candidate) === text,
  );
  return spacing === undefined ? null : { value, spacing };
};

const encodeInlineText = (text: string): unknown => {
  const json = jsonSpacing(text);
  if (json !== null && canonicalJson(json.value).length > 2) {
    return { $json: json.value, $spacing: json.spacing };
  }
  return text.includes('\n') ? { $lines: text.split('\n') } : text;
};

export const encodeArchiveRecord = async ({
  objectName,
  record,
  folder,
  fileName,
}: {
  objectName: string;
  record: DataSourceRecord;
  // Where the collection's JSON lives. Paths in it are relative to this.
  folder: string;
  // `figures/fig-map-1a2b3c4d`, without an ending.
  fileName: string;
}): Promise<EncodedRecord> => {
  const { hash, objects } = await splitRecord(record);
  const [recordObject, ...assets] = objects;
  if (recordObject.kind !== 'RECORD') {
    throw new WorkspaceArchiveError('A record could not be read.');
  }
  const content = JSON.parse(recordObject.json) as Record<string, unknown>;
  const files = new Map<string, Uint8Array>();
  const assetByHash = new Map(
    assets.map((asset) => [
      asset.hash,
      asset as Extract<StoredObject, { kind: 'ASSET' }>,
    ]),
  );

  const writeFile = (ending: string, bytes: Uint8Array): string => {
    let relativePath = `${fileName}${ending}`;
    for (let copy = 2; files.has(relativePath); copy += 1) {
      relativePath = `${fileName}-${copy}${ending}`;
    }
    files.set(relativePath, bytes);
    return relativePath;
  };

  const encodeValue = (value: unknown): unknown => {
    if (typeof value === 'string') return encodeInlineText(value);
    if (Array.isArray(value)) return value.map(encodeValue);
    if (!isPlainObject(value)) return value;
    // `$asset` marks where splitRecord took an image out.
    const asset =
      typeof value.$asset === 'string'
        ? assetByHash.get(value.$asset)
        : undefined;
    if (asset !== undefined) {
      return {
        $file: writeFile(archiveImageEnding(asset.mimeType), asset.bytes),
        $mimeType: value.mimeType,
      };
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        escapeKey(key),
        encodeValue(item),
      ]),
    );
  };

  const encodeField = (fieldName: string, value: unknown): unknown => {
    if (typeof value !== 'string' || value.length === 0) {
      return encodeValue(value);
    }
    const jsonEnding = ARCHIVE_JSON_FILE_ENDINGS[objectName]?.[fieldName];
    const json = jsonEnding === undefined ? null : jsonSpacing(value);
    if (jsonEnding !== undefined && json !== null) {
      return {
        $file: writeFile(
          jsonEnding,
          encodeArchiveText(formatArchiveJson(json.value)),
        ),
        $spacing: json.spacing,
      };
    }
    const textEnding = ARCHIVE_TEXT_FILE_ENDINGS[objectName]?.[fieldName];
    return textEnding !== undefined && survivesAsUtf8(value)
      ? { $file: writeFile(textEnding, encodeArchiveText(value)) }
      : encodeInlineText(value);
  };

  const { id: _id, name, ...fields } = content;
  const entry: ArchiveJson = { id: record.id };
  if (name !== undefined) entry.name = encodeValue(name);
  // Marks a record that was deleted and can still be brought back.
  if (typeof record.deletedAt === 'string') entry.deletedAt = record.deletedAt;
  for (const [fieldName, value] of Object.entries(fields)) {
    if (
      NEVER_WRITTEN_FIELDS.includes(fieldName) ||
      (RECORD_DETAIL_FIELDS as readonly string[]).includes(fieldName)
    ) {
      continue;
    }
    entry[fieldName] = encodeField(fieldName, value);
  }

  const details: ArchiveJson = {};
  for (const fieldName of RECORD_DETAIL_FIELDS) {
    if (record[fieldName] !== undefined) {
      details[fieldName] = JSON.parse(canonicalJson(record[fieldName]));
    }
  }

  return {
    hash,
    entry,
    details,
    files: [...files].map(([relativePath, bytes]) => ({
      path: `${folder}/${relativePath}`,
      bytes,
    })),
  };
};

export type ArchiveFileReader = {
  // Throws for a path the manifest does not list.
  sha256Of: (path: string) => ContentHash;
  readText: (path: string) => Promise<string>;
};

export type DecodedRecord = {
  hash: ContentHash;
  // As the history stores it: images are `$asset` links, not yet loaded.
  storedForm: Record<string, unknown> & { id: string };
  // Values the history leaves out.
  details: Record<string, unknown>;
  isDeleted: boolean;
  assetPaths: Map<ContentHash, string>;
};

export const decodeArchiveRecord = async ({
  entry,
  details,
  folder,
  reader,
}: {
  entry: unknown;
  details: unknown;
  folder: string;
  reader: ArchiveFileReader;
}): Promise<DecodedRecord> => {
  if (!isPlainObject(entry) || typeof entry.id !== 'string') {
    throw new WorkspaceArchiveError(
      `${folder} holds a record that cannot be read. Nothing was imported.`,
    );
  }
  const assetPaths = new Map<ContentHash, string>();

  const decodeValue = async (value: unknown): Promise<unknown> => {
    if (Array.isArray(value)) return Promise.all(value.map(decodeValue));
    if (!isPlainObject(value)) return value;
    if (typeof value.$file === 'string') {
      const path = `${folder}/${value.$file}`;
      const sha256 = reader.sha256Of(path);
      if (typeof value.$mimeType === 'string') {
        assetPaths.set(sha256, path);
        return { $asset: sha256, mimeType: value.$mimeType };
      }
      const text = await reader.readText(path);
      if (typeof value.$spacing !== 'number') return text;
      try {
        return JSON.stringify(JSON.parse(text), null, value.$spacing);
      } catch {
        throw new WorkspaceArchiveError(
          `${path} is not valid JSON. Nothing was imported.`,
        );
      }
    }
    if (value.$json !== undefined) {
      return JSON.stringify(
        value.$json,
        null,
        typeof value.$spacing === 'number' ? value.$spacing : 0,
      );
    }
    if (Array.isArray(value.$lines)) return value.$lines.join('\n');
    return Object.fromEntries(
      await Promise.all(
        Object.entries(value).map(async ([key, item]) => [
          unescapeKey(key),
          await decodeValue(item),
        ]),
      ),
    );
  };

  const { deletedAt, ...content } = entry;
  const allDetails = isPlainObject(details) ? details : {};
  const { createdAt, createdBy, ...outsideHistory } = allDetails;
  const storedForm = {
    ...((await decodeValue(content)) as Record<string, unknown>),
    ...(createdAt === undefined ? {} : { createdAt }),
    ...(createdBy === undefined ? {} : { createdBy }),
    id: entry.id,
  };
  const isDeleted = typeof deletedAt === 'string';
  return {
    hash: await hashText(canonicalJson(storedForm)),
    storedForm,
    details: {
      ...outsideHistory,
      deletedAt: isDeleted ? deletedAt : null,
    },
    isDeleted,
    assetPaths,
  };
};
