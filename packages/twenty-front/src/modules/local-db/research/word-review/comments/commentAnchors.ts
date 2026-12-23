import {
  diffIntoHunks,
  movePosition,
} from '@/local-db/research/word-review/textHunks';
import {
  sourceFieldKey,
  type SourceField,
} from '@/local-db/research/word-review/wordReviewTypes';

import { type CommentRecord } from './commentFields';

// A comment is tied to words, not to a number of characters: the words, what
// stood around them, and where they were when last seen.

export type Passage = { start: number; end: number };

export type CommentAnchorFields = Pick<
  CommentRecord,
  | 'anchorObject'
  | 'anchorRecordId'
  | 'anchorField'
  | 'anchorStart'
  | 'anchorBefore'
  | 'anchorAfter'
  | 'quote'
>;

const CONTEXT_LENGTH = 40;
// A short passage occurs in many places, so its surroundings have to agree.
const TELLING_LENGTH = 12;

export const anchorAt = (
  field: SourceField,
  text: string,
  { start, end }: Passage,
): CommentAnchorFields => ({
  anchorObject: field.objectName,
  anchorRecordId: field.recordId,
  anchorField: field.field,
  anchorStart: start,
  anchorBefore: text.slice(Math.max(0, start - CONTEXT_LENGTH), start),
  anchorAfter: text.slice(end, end + CONTEXT_LENGTH),
  quote: text.slice(start, end),
});

export const NO_ANCHOR: CommentAnchorFields = {
  anchorObject: null,
  anchorRecordId: null,
  anchorField: null,
  anchorStart: null,
  anchorBefore: null,
  anchorAfter: null,
};

export const anchorFieldOf = (
  comment: CommentAnchorFields,
): SourceField | undefined =>
  typeof comment.anchorObject === 'string' &&
  typeof comment.anchorRecordId === 'string' &&
  typeof comment.anchorField === 'string'
    ? {
        objectName: comment.anchorObject as SourceField['objectName'],
        recordId: comment.anchorRecordId,
        field: comment.anchorField,
      }
    : undefined;

export const anchorKeyOf = (
  comment: CommentAnchorFields,
): string | undefined => {
  const field = anchorFieldOf(comment);
  return field === undefined ? undefined : sourceFieldKey(field);
};

const sharedEnd = (first: string, second: string): number => {
  let length = 0;
  while (
    length < Math.min(first.length, second.length) &&
    first[first.length - 1 - length] === second[second.length - 1 - length]
  ) {
    length += 1;
  }
  return length;
};

const sharedStart = (first: string, second: string): number => {
  let length = 0;
  while (
    length < Math.min(first.length, second.length) &&
    first[length] === second[length]
  ) {
    length += 1;
  }
  return length;
};

const findBetween = (
  text: string,
  before: string,
  after: string,
  quoteLength: number,
): Passage | undefined => {
  // Enough of both sides to know the place, though the words are gone.
  const lead = before.slice(-TELLING_LENGTH * 2);
  const tail = after.slice(0, TELLING_LENGTH * 2);
  if (lead.trim().length < TELLING_LENGTH / 2) return undefined;
  if (tail.trim().length < TELLING_LENGTH / 2) return undefined;
  const leadAt = text.indexOf(lead);
  if (leadAt < 0) return undefined;
  const start = leadAt + lead.length;
  const end = text.indexOf(tail, start);
  return end < start || end - start > quoteLength * 2 + CONTEXT_LENGTH
    ? undefined
    : { start, end };
};

// Where the passage is now, or undefined when it is no longer there.
export const findPassage = (
  text: string,
  {
    quote,
    anchorStart,
    anchorBefore,
    anchorAfter,
  }: Omit<
    CommentAnchorFields,
    'anchorObject' | 'anchorRecordId' | 'anchorField'
  >,
): Passage | undefined => {
  const words = quote ?? '';
  const before = anchorBefore ?? '';
  const after = anchorAfter ?? '';
  const expected = anchorStart ?? 0;
  if (words.length === 0) {
    const point = findBetween(text, before, after, 0);
    if (point !== undefined) return point;
    // At the very start or end there is only one side to go by.
    return text.slice(0, expected).endsWith(before) &&
      text.slice(expected).startsWith(after)
      ? { start: expected, end: expected }
      : undefined;
  }
  let best: { start: number; score: number } | undefined;
  let start = text.indexOf(words);
  while (start >= 0) {
    const context =
      sharedEnd(text.slice(0, start), before) +
      sharedStart(text.slice(start + words.length), after);
    const isKnown =
      words.length >= TELLING_LENGTH ||
      context >= Math.min(6, before.length + after.length);
    const score =
      context - Math.abs(start - expected) / Math.max(1, text.length);
    if (isKnown && (best === undefined || score > best.score)) {
      best = { start, score };
    }
    start = text.indexOf(words, start + 1);
  }
  return best === undefined
    ? findBetween(text, before, after, words.length)
    : { start: best.start, end: best.start + words.length };
};

// The anchor after its text was edited, or undefined when nothing about it
// changed. A comment on words that were deleted keeps what it was about.
export const followAnchor = (
  anchor: CommentAnchorFields,
  before: string,
  after: string,
): CommentAnchorFields | undefined => {
  const field = anchorFieldOf(anchor);
  if (field === undefined || before === after) return undefined;
  const passage = findPassage(before, anchor);
  if (passage === undefined) return undefined;
  const hunks = diffIntoHunks(before, after);
  const start = movePosition(hunks, passage.start, 'START');
  const end = movePosition(hunks, passage.end, 'END');
  const isPoint = passage.start === passage.end;
  if (!isPoint && end <= start) return undefined;
  const moved = anchorAt(field, after, {
    start,
    end: isPoint ? start : end,
  });
  const isSame =
    moved.anchorStart === anchor.anchorStart &&
    moved.quote === anchor.quote &&
    moved.anchorBefore === anchor.anchorBefore &&
    moved.anchorAfter === anchor.anchorAfter;
  return isSame ? undefined : moved;
};
