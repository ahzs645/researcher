import { type DataSourceRecord } from 'twenty-shared/data-source';

import { encodeBase64 } from '@/local-db/research/history/researchHistoryObjects';
import {
  type ContentHash,
  type RemovedSavePoint,
  type SavePoint,
  type StoredObject,
} from '@/local-db/research/history/researchHistoryTypes';

import { WorkspaceArchiveError } from './workspaceArchiveFormat';
import { isPlainObject } from './workspaceArchiveRecordFiles';
import { type RecordVersions } from './workspaceRecordVersions';

// What an import works from, whether it came from a workspace archive or from
// one paper's ZIP.

export type IncomingRecord = {
  hash: ContentHash;
  isDeleted: boolean;
  // As the history stores it: images are `$asset` links, not yet loaded.
  storedForm: Record<string, unknown> & { id: string };
  // The values the history leaves out: times of change, position, deletion.
  details: Record<string, unknown>;
};

export type IncomingRecords = Map<string, Map<string, IncomingRecord>>;

export type IncomingHistory = {
  heads: Record<string, ContentHash>;
  // Parents before the save points made from them.
  savePoints: SavePoint[];
  removedSavePoints: RemovedSavePoint[];
  objectHashes: ContentHash[];
  getObject: (hash: ContentHash) => Promise<StoredObject>;
};

export type IncomingWorkspace = {
  scope: 'WORKSPACE' | 'PAPER';
  title: string;
  lastChangedAt?: string;
  workspaceMode?: 'SOLO' | 'LAB';
  records: IncomingRecords;
  history: IncomingHistory;
  recordVersions: RecordVersions;
  // Objects the file says nothing about. What is here of them stays.
  leftOutObjects?: string[];
  readAsset: (hash: ContentHash) => Promise<Uint8Array>;
};

export const EMPTY_INCOMING_HISTORY: IncomingHistory = {
  heads: {},
  savePoints: [],
  removedSavePoints: [],
  objectHashes: [],
  getObject: async () => {
    throw new WorkspaceArchiveError('This file has no history.');
  },
};

// The complete record again, with its images.
export const loadIncomingRecord = async (
  incoming: Pick<IncomingWorkspace, 'readAsset'>,
  record: Pick<IncomingRecord, 'storedForm' | 'details'>,
): Promise<DataSourceRecord> => {
  const putBackAssets = async (value: unknown): Promise<unknown> => {
    if (Array.isArray(value)) return Promise.all(value.map(putBackAssets));
    if (!isPlainObject(value)) return value;
    if (typeof value.$asset === 'string') {
      const bytes = await incoming.readAsset(value.$asset);
      return `data:${String(value.mimeType)};base64,${encodeBase64(bytes)}`;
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
  return {
    ...((await putBackAssets(record.storedForm)) as Record<string, unknown>),
    ...record.details,
    id: record.storedForm.id,
  } as DataSourceRecord;
};
