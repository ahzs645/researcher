import { type NewComment } from 'document-kit/word-review';

import {
  parseSourceFieldKey,
  type SentCopy,
  type SentParagraph,
} from '@/local-db/research/word-review/wordReviewTypes';

import { anchorKeyOf, findPassage } from './commentAnchors';
import { type CommentRecord, initialsOf } from './commentFields';

type PrintedPlace = { paragraph: number; offset: number };

const printedPosition = (
  { source, text }: SentParagraph,
  position: number,
  side: 'START' | 'END',
): number => {
  const spans = source?.spans ?? [];
  if (side === 'START') {
    for (const span of spans) {
      if (position < span.sourceEnd) {
        const isPlain =
          span.kind === 'TEXT' &&
          span.sourceEnd - span.sourceStart ===
            span.printedEnd - span.printedStart;
        return isPlain && position > span.sourceStart
          ? span.printedStart + position - span.sourceStart
          : span.printedStart;
      }
    }
    return text.length;
  }
  for (const span of [...spans].reverse()) {
    if (position > span.sourceStart) {
      const isPlain =
        span.kind === 'TEXT' &&
        span.sourceEnd - span.sourceStart ===
          span.printedEnd - span.printedStart;
      return isPlain && position < span.sourceEnd
        ? span.printedStart + position - span.sourceStart
        : span.printedEnd;
    }
  }
  return 0;
};

const printedRange = (
  { paragraphs, sources }: SentCopy,
  comment: CommentRecord,
): { start: PrintedPlace; end: PrintedPlace } | undefined => {
  const key = anchorKeyOf(comment);
  if (key === undefined || sources[key] === undefined) return undefined;
  const passage = findPassage(sources[key], comment);
  if (passage === undefined) return undefined;
  const touched = paragraphs.flatMap((paragraph, index) =>
    paragraph.source?.key === key &&
    paragraph.source.start <= passage.end &&
    passage.start <= paragraph.source.end
      ? [{ paragraph, index }]
      : [],
  );
  const [first] = touched;
  const last = touched[touched.length - 1];
  if (first === undefined || last === undefined) return undefined;
  const start = printedPosition(first.paragraph, passage.start, 'START');
  const end = printedPosition(last.paragraph, passage.end, 'END');
  return {
    start: { paragraph: first.index, offset: start },
    end: {
      paragraph: last.index,
      offset: first === last ? Math.max(start, end) : end,
    },
  };
};

// Whether a comment is about text the file was made without: words of a side
// that is off, or a whole section or figure that is.
const isOnHiddenText = (
  { sources, hidden }: SentCopy,
  comment: CommentRecord,
  switchedOffIds: ReadonlySet<string>,
): boolean => {
  if (switchedOffIds.has(comment.anchorRecordId ?? '')) return true;
  const key = anchorKeyOf(comment);
  const ranges = key === undefined ? undefined : hidden?.[key];
  if (key === undefined || ranges === undefined) return false;
  const passage = findPassage(sources[key], comment);
  return (
    passage !== undefined &&
    ranges.some(
      ({ start, end }) => start <= passage.start && passage.end <= end,
    )
  );
};

// What was set aside must not get out through a remark about it. The replies
// go with the comment they answer.
export const splitHiddenComments = (
  comments: CommentRecord[],
  sentCopy: SentCopy,
  switchedOffIds: ReadonlySet<string>,
): { shown: CommentRecord[]; leftOut: CommentRecord[] } => {
  const hiddenIds = new Set(
    comments
      .filter((comment) => isOnHiddenText(sentCopy, comment, switchedOffIds))
      .map(({ id }) => id),
  );
  const isLeftOut = ({ id, parentCommentId }: CommentRecord) =>
    hiddenIds.has(id) || hiddenIds.has(parentCommentId ?? '');
  return {
    shown: comments.filter((comment) => !isLeftOut(comment)),
    leftOut: comments.filter(isLeftOut),
  };
};

const byTime = (first: CommentRecord, second: CommentRecord): number =>
  (first.writtenAt ?? '').localeCompare(second.writtenAt ?? '') ||
  String(first.createdAt).localeCompare(String(second.createdAt));

// The comments of a paper as Word comments on the file that was printed from
// it. One whose words are gone, or that is about the paper as a whole, goes to
// the title: left out, it would look answered.
export const wordComments = (
  comments: CommentRecord[],
  sentCopy: SentCopy,
): NewComment[] => {
  const title = Math.max(
    0,
    sentCopy.paragraphs.findIndex(
      ({ source }) =>
        source !== undefined &&
        parseSourceFieldKey(source.key).objectName === 'manuscript',
    ),
  );
  const wholePaper = {
    start: { paragraph: title, offset: 0 },
    end: {
      paragraph: title,
      offset: sentCopy.paragraphs[title]?.text.length ?? 0,
    },
  };
  const ordered = [...comments].sort(byTime);
  const ids = new Set(comments.map(({ id }) => id));
  const roots = ordered.filter(
    ({ parentCommentId }) =>
      typeof parentCommentId !== 'string' || !ids.has(parentCommentId),
  );
  return roots.flatMap((root) => {
    const range = printedRange(sentCopy, root) ?? wholePaper;
    const thread = [
      root,
      ...ordered.filter(({ parentCommentId }) => parentCommentId === root.id),
    ];
    return thread.map(
      (comment): NewComment => ({
        key: comment.id,
        ...(comment === root ? {} : { parentKey: root.id }),
        author: comment.authorName ?? '',
        initials:
          comment.authorInitials ?? initialsOf(comment.authorName ?? ''),
        ...(typeof comment.writtenAt === 'string'
          ? { date: comment.writtenAt }
          : {}),
        text: comment.body ?? '',
        resolved: root.isResolved === true,
        range,
      }),
    );
  });
};
