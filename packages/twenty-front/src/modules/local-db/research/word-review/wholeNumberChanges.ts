import { type ParagraphChange } from './paragraphChanges';
import { BREAK, type StreamPiece } from './receivedGroups';
import { type SentParagraph } from './wordReviewTypes';

const textOf = (pieces: StreamPiece[]): string =>
  pieces.map(({ text }) => text).join('');

const isAdjoining = (
  { start, end, inserted }: ParagraphChange,
  from: number,
  to: number,
): boolean =>
  (start === end &&
    ((start === from && /[\d.,+−-]$/.test(textOf(inserted))) ||
      (start === to && /^[.,]?\d/.test(textOf(inserted))))) ||
  // A longer change that stops at the number and types digits against it.
  (start < end &&
    ((end === from && /[\d+−-]$/.test(textOf(inserted))) ||
      (start === to && /^[.,]?\d/.test(textOf(inserted)))));

// A co-author who turns 4.90 into 5.10 may have changed two of its digits, or
// typed one in front. Taken one by one those are nonsense, and a digit beside a
// number of the paper would print as part of it. So what one person did to one
// number is one change, of the whole number.
export const joinChangesOfNumbers = (
  changes: ParagraphChange[],
  text: string,
  sent: SentParagraph[],
  starts: number[],
  paragraphAt: (position: number) => StreamPiece['paragraph'] | undefined,
): ParagraphChange[] => {
  const numbers = sent.flatMap(({ source }, index) =>
    (source?.spans ?? [])
      .filter(({ kind }) => kind === 'VALUE')
      .map(({ printedStart, printedEnd }) => ({
        from: starts[index] + printedStart,
        to: starts[index] + printedEnd,
      })),
  );
  return numbers.reduce((current, { from, to }) => {
    const own = current.filter(
      (change) =>
        (change.start < to && from < change.end) ||
        (change.start === change.end &&
          from < change.start &&
          change.start < to) ||
        isAdjoining(change, from, to),
    );
    const [first] = own;
    if (
      first === undefined ||
      (own.length === 1 && first.start <= from && to <= first.end) ||
      own.some(
        ({ author, isTracked, start, end, inserted }) =>
          author !== first.author ||
          isTracked !== first.isTracked ||
          text.slice(start, end).includes(BREAK) ||
          inserted.some(({ isBreak }) => isBreak),
      )
    ) {
      return current;
    }
    const paragraph = first.inserted[0]?.paragraph ?? paragraphAt(from);
    if (paragraph === undefined) return current;
    const start = Math.min(from, first.start);
    const end = Math.max(to, own[own.length - 1].end);
    const inserted: StreamPiece[] = [];
    let at = start;
    const keep = (until: number) => {
      if (until <= at) return;
      inserted.push({
        text: text.slice(at, until),
        isBreak: false,
        revisions: [],
        paragraph,
        offset: 0,
      });
    };
    for (const change of own) {
      keep(change.start);
      inserted.push(...change.inserted);
      at = Math.max(at, change.end);
    }
    keep(end);
    return current.flatMap((change) =>
      change === first
        ? [{ ...first, start, end, inserted }]
        : own.includes(change)
          ? []
          : [change],
    );
  }, changes);
};
