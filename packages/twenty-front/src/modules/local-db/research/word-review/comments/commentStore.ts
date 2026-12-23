import { type Dexie } from 'dexie';

import { isLiveRecord } from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  parseSourceFieldKey,
  type ReviewItem,
  type SourceField,
} from '@/local-db/research/word-review/wordReviewTypes';

import {
  anchorAt,
  type CommentAnchorFields,
  followAnchor,
  NO_ANCHOR,
  type Passage,
} from './commentAnchors';
import {
  COMMENT_OBJECT_NAME,
  commentExcerpt,
  type CommentRecord,
  commentSourceKey,
  initialsOf,
  sourceKeysOf,
  writtenNow,
} from './commentFields';

// Each function runs in the transaction it is called in, or in one of its own,
// and gives back the ids it wrote, for the caller to announce.

// Left out rather than empty, so a comment that travels in a ZIP comes back as
// the record it was.
const withoutEmpty = (comment: CommentRecord): CommentRecord =>
  Object.fromEntries(
    Object.entries(comment).filter(
      ([fieldName, value]) =>
        (value !== null && value !== '') || fieldName === 'deletedAt',
    ),
  ) as CommentRecord;

const commentTable = (database: Dexie) =>
  database.table<CommentRecord, string>(COMMENT_OBJECT_NAME);

export const listComments = async (
  database: Dexie,
  manuscriptId: string,
): Promise<CommentRecord[]> =>
  (
    await commentTable(database)
      .where('manuscriptId')
      .equals(manuscriptId)
      .toArray()
  ).filter(isLiveRecord) as CommentRecord[];

export type NewComment = {
  manuscriptId: string;
  body: string;
  authorName: string;
  parentCommentId?: string;
  place?: { field: SourceField; text: string; passage: Passage };
};

export const addComment = async (
  database: Dexie,
  { manuscriptId, body, authorName, parentCommentId, place }: NewComment,
  now = new Date(),
): Promise<CommentRecord> => {
  const createdAt = now.toISOString();
  const writtenAt = writtenNow(now);
  const text = body.trim();
  const comment: CommentRecord = {
    id: crypto.randomUUID(),
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
    position: 0,
    manuscriptId,
    name: commentExcerpt(text),
    body: text,
    authorName: authorName.trim(),
    authorInitials: initialsOf(authorName),
    writtenAt,
    isResolved: false,
    parentCommentId: parentCommentId ?? null,
    sourceKey: commentSourceKey({
      author: authorName,
      date: writtenAt,
      text,
    }),
    ...NO_ANCHOR,
    quote: '',
    ...(place === undefined
      ? {}
      : anchorAt(place.field, place.text, place.passage)),
  };
  await commentTable(database).add(withoutEmpty(comment));
  return comment;
};

export const changeComment = async (
  database: Dexie,
  id: string,
  change: { body?: string; isResolved?: boolean },
  now = new Date(),
): Promise<void> => {
  const body = change.body?.trim();
  await commentTable(database).update(id, {
    ...(body === undefined ? {} : { body, name: commentExcerpt(body) }),
    ...(change.isResolved === undefined
      ? {}
      : { isResolved: change.isResolved }),
    updatedAt: now.toISOString(),
  });
};

// A comment goes with its replies, which say nothing on their own. The
// records stay, as everywhere in the app, so deleting can be undone.
export const setCommentDeleted = async (
  database: Dexie,
  id: string,
  isDeleted: boolean,
  now = new Date(),
): Promise<string[]> => {
  const table = commentTable(database);
  return database.transaction('rw', table, async () => {
    const comment = await table.get(id);
    if (comment === undefined) return [];
    const changedAt = now.toISOString();
    const thread = (
      await table.where('manuscriptId').equals(comment.manuscriptId).toArray()
    ).filter(
      (other) =>
        other.id === id ||
        (other.parentCommentId === id &&
          (isDeleted
            ? isLiveRecord(other)
            : other.deletedAt === comment.deletedAt)),
    );
    for (const { id: ownId } of thread) {
      await table.update(ownId, {
        deletedAt: isDeleted ? changedAt : null,
        updatedAt: changedAt,
      });
    }
    return thread.map(({ id: ownId }) => ownId);
  });
};

// Keeps the comments of one text on their words when the text is saved.
export const followTextChange = async (
  database: Dexie,
  {
    manuscriptId,
    field,
    before,
    after,
  }: {
    manuscriptId: string;
    field: SourceField;
    before: string;
    after: string;
  },
): Promise<string[]> => {
  if (before === after) return [];
  const table = commentTable(database);
  const changed: string[] = [];
  for (const comment of await listComments(database, manuscriptId)) {
    if (
      comment.anchorObject !== field.objectName ||
      comment.anchorRecordId !== field.recordId ||
      comment.anchorField !== field.field
    ) {
      continue;
    }
    const moved = followAnchor(comment, before, after);
    if (moved === undefined) continue;
    await table.put(withoutEmpty({ ...comment, ...moved }));
    changed.push(comment.id);
  }
  return changed;
};

// The comments of a Word file, added once however often they come back.
export const addReviewComments = async (
  database: Dexie,
  {
    manuscriptId,
    items,
    locate,
    now,
  }: {
    manuscriptId: string;
    // Comments and their replies, in the order of the file.
    items: ReviewItem[];
    // Where a passage of the sent text is in the paper now.
    locate: (anchor: {
      key: string;
      start: number;
      end: number;
    }) => { text: string; passage: Passage } | undefined;
    now: string;
  },
): Promise<string[]> => {
  const table = commentTable(database);
  const known = new Map<string, CommentRecord>();
  for (const comment of await listComments(database, manuscriptId)) {
    for (const key of sourceKeysOf(comment)) known.set(key, comment);
  }
  const idByFileId = new Map<string, string>();
  const written: string[] = [];
  for (const { author, date, comment, detail } of items) {
    if (comment === undefined) continue;
    const sourceKey = commentSourceKey({ author, date, text: comment.text });
    const existing = known.get(sourceKey);
    if (existing !== undefined) {
      idByFileId.set(comment.fileId, existing.id);
      // Resolved in Word since, and in no other way different.
      if (comment.isResolved && existing.isResolved !== true) {
        await table.update(existing.id, { isResolved: true, updatedAt: now });
        written.push(existing.id);
      }
      continue;
    }
    const place =
      comment.anchor === undefined ? undefined : locate(comment.anchor);
    const parentId =
      comment.parentFileId === undefined
        ? undefined
        : idByFileId.get(comment.parentFileId);
    const anchor: CommentAnchorFields =
      parentId !== undefined ||
      place === undefined ||
      comment.anchor === undefined
        ? { ...NO_ANCHOR, quote: parentId === undefined ? comment.quote : '' }
        : anchorAt(
            parseSourceFieldKey(comment.anchor.key),
            place.text,
            place.passage,
          );
    const record: CommentRecord = {
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      position: 0,
      manuscriptId,
      name: commentExcerpt(comment.text),
      body: comment.text,
      authorName: author ?? '',
      authorInitials: comment.initials ?? initialsOf(author ?? ''),
      writtenAt: date ?? null,
      isResolved: comment.isResolved,
      parentCommentId: parentId ?? null,
      sourceKey,
      ...anchor,
    };
    // A picture or a header has no place here, but the words about it do.
    if (detail !== undefined && record.quote === '') {
      record.quote = comment.quote;
    }
    await table.add(withoutEmpty(record));
    known.set(sourceKey, record);
    idByFileId.set(comment.fileId, record.id);
    written.push(record.id);
    // An answer to something settled opens it again, as it does in Word.
    const parent =
      parentId === undefined ? undefined : await table.get(parentId);
    if (parent?.isResolved === true && !comment.isResolved) {
      await table.update(parent.id, { isResolved: false, updatedAt: now });
      written.push(parent.id);
    }
  }
  return written;
};

// A copied paper gets new ids, and its comments have to follow.
export const withCopiedCommentLinks = <TRecord extends Record<string, unknown>>(
  record: TRecord,
  newIdOf: (id: string) => string | undefined,
): TRecord => {
  const renewed = Object.fromEntries(
    ['anchorRecordId', 'parentCommentId'].flatMap((fieldName) => {
      const id = record[fieldName];
      const newId = typeof id === 'string' ? newIdOf(id) : undefined;
      return newId === undefined ? [] : [[fieldName, newId]];
    }),
  );
  return { ...record, ...renewed };
};

// The comments of a paper on its duplicate. `newIds` are the ids its parts got
// there; a comment on a part that was not copied would hang on the original.
export const copyComments = async (
  database: Dexie,
  manuscriptId: string,
  copyId: string,
  newIds: ReadonlyMap<string, string>,
): Promise<string[]> => {
  const comments = await listComments(database, manuscriptId);
  const ids = new Map([
    ...newIds,
    [manuscriptId, copyId] as const,
    ...comments.map(({ id }) => [id, crypto.randomUUID()] as const),
  ]);
  const copies = comments.map((comment) => ({
    ...withCopiedCommentLinks(comment, (id) => ids.get(id)),
    id: ids.get(comment.id) ?? crypto.randomUUID(),
    manuscriptId: copyId,
  }));
  await commentTable(database).bulkAdd(copies);
  return copies.map(({ id }) => id);
};
