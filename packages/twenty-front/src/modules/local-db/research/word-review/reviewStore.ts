import { type Dexie } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { isLiveRecord } from '@/local-db/research/history/researchHistoryPaperRecords';

import {
  type ReceivedFile,
  type ReviewDecisions,
  type SentCopy,
} from './wordReviewTypes';

export const WORD_REVIEW_OBJECT_NAME = 'wordReview';

export type WordReviewRecord = DataSourceRecord & {
  name?: string | null;
  paperId?: string | null;
  kind?: 'SENT' | 'RECEIVED' | null;
  sentCopyId?: string | null;
  fileHash?: string | null;
  content?: string | null;
  decisions?: string | null;
};

export type StoredReview = {
  id: string;
  file: ReceivedFile;
  decisions: ReviewDecisions;
  updatedAt: string;
};

export const reviewTable = (database: Dexie) =>
  database.table<WordReviewRecord, string>(WORD_REVIEW_OBJECT_NAME);

const parse = <TValue>(text: string | null | undefined): TValue | undefined => {
  try {
    return JSON.parse(text ?? '') as TValue;
  } catch {
    return undefined;
  }
};

const listRecords = async (
  database: Dexie,
  kind: 'SENT' | 'RECEIVED',
  isWanted: (record: WordReviewRecord) => boolean,
): Promise<WordReviewRecord[]> =>
  reviewTable(database)
    .filter(
      (record) =>
        isLiveRecord(record) && record.kind === kind && isWanted(record),
    )
    .toArray();

export const saveSentCopy = async (
  database: Dexie,
  sentCopy: SentCopy,
): Promise<void> => {
  const [known] = await listRecords(
    database,
    'SENT',
    ({ sentCopyId }) => sentCopyId === sentCopy.id,
  );
  // The same version sent again, to someone else for example.
  if (known !== undefined) {
    await reviewTable(database).update(known.id, {
      updatedAt: sentCopy.createdAt,
    });
    return;
  }
  await reviewTable(database).add({
    id: crypto.randomUUID(),
    createdAt: sentCopy.createdAt,
    updatedAt: sentCopy.createdAt,
    deletedAt: null,
    position: 0,
    name: sentCopy.fileName,
    paperId: sentCopy.manuscriptId,
    kind: 'SENT',
    sentCopyId: sentCopy.id,
    content: JSON.stringify(sentCopy),
  });
};

export const findSentCopy = async (
  database: Dexie,
  id: string,
): Promise<SentCopy | undefined> => {
  const [record] = await listRecords(
    database,
    'SENT',
    ({ sentCopyId }) => sentCopyId === id,
  );
  return parse<SentCopy>(record?.content);
};

const toStoredReview = (record: WordReviewRecord): StoredReview | undefined => {
  const file = parse<ReceivedFile>(record.content);
  return file === undefined
    ? undefined
    : {
        id: record.id,
        file,
        decisions: parse<ReviewDecisions>(record.decisions) ?? {},
        updatedAt: String(record.updatedAt ?? ''),
      };
};

// Newest first.
export const listReviews = async (
  database: Dexie,
  manuscriptId: string,
): Promise<StoredReview[]> =>
  (
    await listRecords(
      database,
      'RECEIVED',
      ({ paperId }) => paperId === manuscriptId,
    )
  )
    .flatMap((record) => toStoredReview(record) ?? [])
    .sort((first, second) =>
      second.file.receivedAt.localeCompare(first.file.receivedAt),
    );

export const readReview = async (
  database: Dexie,
  id: string,
): Promise<StoredReview | undefined> => {
  const record = await reviewTable(database).get(id);
  return isLiveRecord(record)
    ? toStoredReview(record as WordReviewRecord)
    : undefined;
};

export const findReviewOfFile = async (
  database: Dexie,
  manuscriptId: string,
  fileHash: string,
): Promise<StoredReview | undefined> => {
  const [record] = await listRecords(
    database,
    'RECEIVED',
    (candidate) =>
      candidate.paperId === manuscriptId && candidate.fileHash === fileHash,
  );
  return record === undefined ? undefined : toStoredReview(record);
};

export const addReview = async (
  database: Dexie,
  manuscriptId: string,
  fileHash: string,
  file: ReceivedFile,
): Promise<StoredReview> => {
  const id = crypto.randomUUID();
  await reviewTable(database).add({
    id,
    createdAt: file.receivedAt,
    updatedAt: file.receivedAt,
    deletedAt: null,
    position: 0,
    name: file.fileName,
    paperId: manuscriptId,
    kind: 'RECEIVED',
    sentCopyId: file.sentCopyId ?? null,
    fileHash,
    content: JSON.stringify(file),
    decisions: '{}',
  });
  return { id, file, decisions: {}, updatedAt: file.receivedAt };
};

// Only the named decisions change, so two tabs on one review keep each
// other's. `undefined` takes a decision back.
export const changeDecisions = async (
  database: Dexie,
  id: string,
  changes: Record<string, ReviewDecisions[string] | undefined>,
  now = new Date(),
): Promise<ReviewDecisions> => {
  const table = reviewTable(database);
  return database.transaction('rw', table, async () => {
    const record = await table.get(id);
    const decisions = parse<ReviewDecisions>(record?.decisions) ?? {};
    for (const [itemId, decision] of Object.entries(changes)) {
      if (decision === undefined) delete decisions[itemId];
      else decisions[itemId] = decision;
    }
    await table.update(id, {
      decisions: JSON.stringify(decisions),
      updatedAt: now.toISOString(),
    });
    return decisions;
  });
};

export const removeReview = async (
  database: Dexie,
  id: string,
  now = new Date(),
): Promise<void> => {
  const deletedAt = now.toISOString();
  await reviewTable(database).update(id, { deletedAt, updatedAt: deletedAt });
};
