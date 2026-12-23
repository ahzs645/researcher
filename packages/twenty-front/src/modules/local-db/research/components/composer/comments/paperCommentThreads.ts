import { type ValueState } from '@/local-db/research/linked-data/namedValues';
import {
  type FigureLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { fillNamedValues } from '@/local-db/research/paper-text/fillNamedValues';
import {
  anchorFieldOf,
  findPassage,
} from '@/local-db/research/word-review/comments/commentAnchors';
import { type CommentRecord } from '@/local-db/research/word-review/comments/commentFields';

export type CommentThread = {
  comment: CommentRecord;
  replies: CommentRecord[];
  // The section it stands in, for a figure the one that shows it.
  sectionId?: string;
  placeLabel: string;
  // Its words can no longer be found.
  isLost: boolean;
};

const WHOLE_PAPER = 'The paper as a whole';

const byTime = (first: CommentRecord, second: CommentRecord): number =>
  (first.writtenAt ?? '').localeCompare(second.writtenAt ?? '') ||
  String(first.createdAt).localeCompare(String(second.createdAt));

// Comments with their replies, in the order of the paper.
export const buildCommentThreads = (
  comments: CommentRecord[],
  sections: SectionLike[],
  figures: FigureLike[],
): CommentThread[] => {
  const ids = new Set(comments.map(({ id }) => id));
  const hasParent = ({ parentCommentId }: CommentRecord): boolean =>
    typeof parentCommentId === 'string' && ids.has(parentCommentId);
  const placed = comments
    .filter((comment) => !hasParent(comment))
    .map((comment) => {
      const thread = {
        comment,
        replies: comments
          .filter(({ parentCommentId }) => parentCommentId === comment.id)
          .sort(byTime),
      };
      const field = anchorFieldOf(comment);
      if (field?.objectName === 'manuscriptSection') {
        const index = sections.findIndex(({ id }) => id === field.recordId);
        const section = sections[index];
        if (section !== undefined) {
          const passage =
            field.field === 'content'
              ? findPassage(section.content ?? '', comment)
              : { start: 0, end: 0 };
          return {
            ...thread,
            sectionId: section.id,
            placeLabel: section.name?.trim() || 'Untitled section',
            isLost: passage === undefined,
            order: [index, passage?.start ?? comment.anchorStart ?? 0],
          };
        }
      }
      if (field?.objectName === 'figure') {
        const figure = figures.find(({ id }) => id === field.recordId);
        if (figure !== undefined) {
          const index = sections.findIndex(({ id }) => id === figure.sectionId);
          return {
            ...thread,
            ...(index < 0 ? {} : { sectionId: sections[index].id }),
            placeLabel: figure.name?.trim() || 'A figure or table',
            isLost: false,
            order: [index < 0 ? sections.length : index, Infinity],
          };
        }
      }
      return {
        ...thread,
        placeLabel: WHOLE_PAPER,
        // It hung on a part that is gone.
        isLost: field !== undefined && field.objectName !== 'manuscript',
        order: [-1, 0],
      };
    });
  return placed
    .sort(
      (first, second) =>
        first.order[0] - second.order[0] ||
        (first.order[1] === second.order[1]
          ? 0
          : first.order[1] - second.order[1]) ||
        byTime(first.comment, second.comment),
    )
    .map(({ order: _order, ...thread }) => thread);
};

const TOKENS =
  /\[\[[^\]\n]*\]\]|\[[@#][^\]\n]*\]|\{\{[^}\n]*\}\}|\$\$?[^$\n]*\$?\$|<\/?su[bp]>|[*_`#|]|\n|\u2029/g;

// The words of a passage without the signs that make them bold or live, in
// the pieces that stand together on the page.
export const plainPieces = (
  source: string,
): Array<{ text: string; start: number }> => {
  const pieces: Array<{ text: string; start: number }> = [];
  let cursor = 0;
  const add = (end: number) => {
    const raw = source.slice(cursor, end);
    const text = raw.trim();
    if (text.length > 0) {
      pieces.push({ text, start: cursor + raw.indexOf(text) });
    }
  };
  for (const match of source.matchAll(TOKENS)) {
    add(match.index);
    cursor = match.index + match[0].length;
  }
  add(source.length);
  return pieces;
};

const QUOTE_LENGTH = 180;

// With its numbers as they print, and without the marks of an optional
// passage it touches.
export const readableQuote = (
  quote: string | null | undefined,
  values: ReadonlyMap<string, ValueState>,
): string => {
  const text = fillNamedValues(quote ?? '', values)
    .replace(/\[\[(?:option:[^\]\n]*|with|\/option)\]\]/g, ' ')
    .replace(/<\/?su[bp]>|\*+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length <= QUOTE_LENGTH
    ? text
    : `${text.slice(0, QUOTE_LENGTH - 1).trimEnd()}…`;
};
