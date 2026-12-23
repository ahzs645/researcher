import { type DataSourceRecord } from 'twenty-shared/data-source';

export const COMMENT_OBJECT_NAME = 'manuscriptComment';

// Where a comment hangs, and what it is known by. Not something its author
// wrote, so a comparison of two versions does not show it.
export const COMMENT_PLACE_FIELDS = [
  'anchorObject',
  'anchorRecordId',
  'anchorField',
  'anchorStart',
  'anchorBefore',
  'anchorAfter',
  'parentCommentId',
  'sourceKey',
] as const;

export type CommentRecord = DataSourceRecord & {
  manuscriptId: string;
  name?: string | null;
  body?: string | null;
  authorName?: string | null;
  authorInitials?: string | null;
  // On the clock of the person who wrote it, as Word keeps it.
  writtenAt?: string | null;
  isResolved?: boolean | null;
  parentCommentId?: string | null;
  quote?: string | null;
  anchorObject?: string | null;
  anchorRecordId?: string | null;
  anchorField?: string | null;
  anchorStart?: number | null;
  anchorBefore?: string | null;
  anchorAfter?: string | null;
  sourceKey?: string | null;
};

const EXCERPT_LENGTH = 60;

export const commentExcerpt = (body: string): string => {
  const line = body.replace(/\s+/g, ' ').trim();
  if (line.length === 0) return 'Comment';
  return line.length <= EXCERPT_LENGTH
    ? line
    : `${line.slice(0, EXCERPT_LENGTH - 1).trimEnd()}…`;
};

// The same comment in another file: programs keep the author, the minute and
// the words, but not the number.
export const commentSourceKey = ({
  author,
  date,
  text,
}: {
  author?: string | null;
  date?: string | null;
  text?: string | null;
}): string =>
  [
    (author ?? '').trim().toLowerCase(),
    (date ?? '').slice(0, 16),
    (text ?? '').replace(/\s+/g, ' ').trim(),
  ].join('|');

export const sourceKeysOf = (comment: CommentRecord): string[] => [
  ...(typeof comment.sourceKey === 'string' ? [comment.sourceKey] : []),
  commentSourceKey({
    author: comment.authorName,
    date: comment.writtenAt,
    text: comment.body,
  }),
];

export const initialsOf = (name: string): string =>
  name
    .split(/[\s-]+/)
    .filter((part) => part.length > 0)
    .map((part) => part[0].toUpperCase())
    .join('')
    .slice(0, 4);

const twoDigits = (value: number): string => String(value).padStart(2, '0');

// Word writes the time on the writer's clock and calls it UTC. Doing the same
// keeps the times of both sides in one order.
export const writtenNow = (now: Date): string =>
  `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}T${twoDigits(now.getHours())}:${twoDigits(now.getMinutes())}:${twoDigits(now.getSeconds())}Z`;
