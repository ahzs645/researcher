import {
  type ReviewParagraph,
  type ReviewPiece,
  type WordReview,
} from 'document-kit/word-review';

import { type SentCopy } from './wordReviewTypes';

const OBJECT = '\uFFFC';

const hasEquations = ({ paragraphs }: WordReview): boolean =>
  paragraphs.some(({ pieces }) => pieces.some(({ kind }) => kind === 'math'));

// Where each equation was sent, by the mark around it.
const equationMarks = ({ paragraphs }: SentCopy): Map<string, string> =>
  new Map(
    paragraphs.flatMap(({ mark, source, equations }) =>
      (source?.spans ?? []).flatMap(
        (span, index): Array<[string, string]> =>
          span.kind === 'EQUATION'
            ? [
                [
                  `${mark}_${index.toString(36)}`,
                  equations.find(({ at }) => at === span.printedStart)?.text ??
                    '',
                ],
              ]
            : [],
      ),
    ),
  );

const insertAt = (
  pieces: readonly ReviewPiece[],
  position: number,
  added: ReviewPiece,
): ReviewPiece[] => {
  const result: ReviewPiece[] = [];
  let at = 0;
  let isIn = false;
  for (const piece of pieces) {
    const end = at + piece.text.length;
    if (!isIn && position <= end) {
      const cut = position - at;
      if (cut > 0) result.push({ ...piece, text: piece.text.slice(0, cut) });
      result.push(added);
      if (cut < piece.text.length) {
        result.push({ ...piece, text: piece.text.slice(cut) });
      }
      isIn = true;
    } else {
      result.push(piece);
    }
    at = end;
  }
  return isIn ? result : [...result, added];
};

const restoreInParagraph = (
  paragraph: ReviewParagraph,
  marks: Map<string, string>,
): { paragraph: ReviewParagraph; at: number[] } => {
  const lost = paragraph.marks
    .filter(({ name, start, end }) => marks.has(name) && end === start)
    .sort((first, second) => first.start - second.start);
  if (lost.length === 0) return { paragraph, at: [] };
  const at = lost.map(({ start }) => start);
  const names = new Map(lost.map(({ name }, index) => [name, index]));
  const moved = (position: number): number =>
    position + at.filter((start) => start < position).length;
  let { pieces } = paragraph;
  lost.forEach(({ name, start }, index) => {
    pieces = insertAt(pieces, start + index, {
      kind: 'math',
      text: OBJECT,
      format: { bold: false, italic: false },
      revisions: [],
      // Its letters are all that is compared.
      math: `<m:t>${marks.get(name) ?? ''}</m:t>`,
    });
  });
  return {
    at,
    paragraph: {
      ...paragraph,
      pieces,
      marks: paragraph.marks.map((mark) => {
        const index = names.get(mark.name);
        const start =
          index === undefined ? moved(mark.start) : mark.start + index;
        return {
          ...mark,
          start,
          ...(mark.end === undefined
            ? {}
            : { end: index === undefined ? moved(mark.end) : start + 1 }),
        };
      }),
      markEnds: paragraph.markEnds.map((mark) => ({
        ...mark,
        offset: moved(mark.offset),
      })),
    },
  };
};

// Some programs drop every equation when they save a Word file. That is not a
// co-author who deleted them all, so they are put back where their marks are,
// and said to be missing once.
export const restoreLostEquations = (
  review: WordReview,
  sentCopy: SentCopy,
): { review: WordReview; lostCount: number } => {
  const marks = equationMarks(sentCopy);
  if (marks.size === 0 || hasEquations(review)) return { review, lostCount: 0 };
  const restored = review.paragraphs.map((paragraph) =>
    restoreInParagraph(paragraph, marks),
  );
  if (restored.every(({ at }) => at.length === 0)) {
    return { review, lostCount: 0 };
  }
  const move = <TPosition extends { paragraph: number; offset: number }>(
    position: TPosition,
  ): TPosition => ({
    ...position,
    offset:
      position.offset +
      (restored[position.paragraph]?.at.filter(
        (start) => start < position.offset,
      ).length ?? 0),
  });
  return {
    lostCount: marks.size,
    review: {
      ...review,
      paragraphs: restored.map(({ paragraph }) => paragraph),
      comments: review.comments.map((comment) =>
        comment.range === undefined
          ? comment
          : {
              ...comment,
              range: {
                start: move(comment.range.start),
                end: move(comment.range.end),
              },
            },
      ),
    },
  };
};

export const describeLostEquations = (count: number): string =>
  count === 1
    ? 'The equation of the paper is not in this file. The program that saved it may not keep equations, so yours stays as it is. If your co-author meant to delete it, delete it yourself.'
    : `None of the ${count} equations of the paper is in this file. The program that saved it does not keep equations, so yours stay as they are. If your co-author changed one, it cannot be seen here.`;
