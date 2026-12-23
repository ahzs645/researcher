import {
  type ReviewCaution,
  type ReviewItem,
  type ReviewItemKind,
} from '@/local-db/research/word-review/wordReviewTypes';

import { findValueNames } from '@/local-db/research/word-review/valueTokens';

import { type ReviewEntry } from './wordReviewEntries';

export const KIND_LABELS: Record<ReviewItemKind, string> = {
  INSERTED: 'Added',
  DELETED: 'Deleted',
  REPLACED: 'Replaced',
  MOVED: 'Moved',
  FORMATTED: 'Look changed',
  PARAGRAPH_ADDED: 'New paragraph',
  PARAGRAPH_DELETED: 'Paragraph deleted',
  PARAGRAPH_SPLIT: 'Paragraph split',
  PARAGRAPHS_JOINED: 'Paragraphs joined',
  COMMENT: 'Comment',
  UNPLACED: 'For you to read',
};

// The time as the co-author's own clock showed it: Word writes it down
// without a time zone, though it looks like one.
export const describeFileDate = (date: string | null | undefined): string => {
  const parts = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(
    date ?? '',
  );
  if (parts === null) return '';
  const [, year, month, day, hour, minute] = parts;
  const moment = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour ?? 0),
    Number(minute ?? 0),
  );
  return moment.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(hour === undefined ? {} : { hour: 'numeric', minute: '2-digit' }),
  });
};

export const describeAuthor = ({ author, isTracked }: ReviewItem): string => {
  const name = author?.trim() ?? '';
  if (name.length > 0) return name;
  return isTracked ? 'Someone without a name' : 'Without Track Changes';
};

const CAUTIONS: Record<ReviewCaution['kind'], string> = {
  CITATION:
    'This edit is inside a citation. The citation stays live: write it the way it should be.',
  CROSS_REFERENCE:
    'This edit is inside a reference to a figure, table or section, which stays live. Write it the way it should be.',
  EQUATION: 'This equation was changed. Compare the two before you accept.',
  VALUE: 'This is one of the paper’s numbers, so it is not typed over here.',
  NOTE: 'This edit is inside a note.',
  CODE: 'This edit is inside a block of code.',
  LABEL: 'This number is made when the paper is exported.',
  CAPTION: 'This is in a caption.',
  CELL: 'This is in a table. Check it against your data before you accept.',
  HEADING: 'This is a heading. Its section keeps its place.',
  OPTIONAL:
    'There is an optional passage here. What the file did not show of it stays in your paper.',
  UNCERTAIN_SIDE:
    'This is a difference between the file and your paper as it is now. It may be your own later edit rather than the co-author’s.',
};

export const describeCaution = ({ item }: ReviewEntry): string | undefined =>
  item.caution === undefined ? undefined : CAUTIONS[item.caution.kind];

export const describeStanding = ({
  standing,
  conflict,
  decision,
  isKnown,
  isOutOfDate,
}: ReviewEntry): string | undefined => {
  // The line below says so.
  if (decision?.state === 'APPLIED') return undefined;
  if (isKnown) return 'This is among the comments of your paper already.';
  if (isOutOfDate) {
    return 'Your paper changed in these words after you accepted this. Decide again.';
  }
  if (standing === 'ALREADY') return 'Your paper says this already.';
  if (standing === 'GONE') {
    return 'This part is no longer in your paper, so there is nowhere to put it.';
  }
  if (standing === 'CONFLICT') {
    if (conflict === undefined) {
      return 'You changed these words too, and the change is in two places at once. Make it in the paper yourself.';
    }
    const numbers = findValueNames(conflict.mine).map(
      ({ name }) => `“${name}”`,
    );
    return numbers.length > 0
      ? `Your paper now has its number ${numbers.join(' and ')} in these words. Keep yours unless the number itself should go.`
      : 'You changed these words too since the file was sent. Choose which to keep, or write a third version.';
  }
  return undefined;
};

export const listRemovedTokens = ({ item }: ReviewEntry): string | undefined =>
  item.removedTokens.length === 0
    ? undefined
    : `Goes with it: ${item.removedTokens.join(', ')}`;
