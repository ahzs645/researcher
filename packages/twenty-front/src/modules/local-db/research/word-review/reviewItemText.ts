import { type ParagraphChange } from './paragraphChanges';
import { BREAK, type StreamPiece } from './receivedGroups';
import { type ReviewItem } from './wordReviewTypes';

export const displayText = (pieces: StreamPiece[]): string =>
  pieces
    .map(({ isBreak, piece, text }) =>
      isBreak
        ? '\n'
        : piece?.kind === 'text'
          ? text
          : piece?.kind === 'math'
            ? '[equation]'
            : piece?.kind === 'note'
              ? '[footnote]'
              : `[${piece?.label ?? 'picture'}]`,
    )
    .join('');

export const readable = (text: string): string =>
  text.replaceAll(BREAK, '\n').replaceAll('\uFFFC', '[equation]');

export const CONTEXT_LENGTH = 220;

// A full stop after “et al.” or “Fig.” ends no sentence.
const SENTENCE_START =
  /(?<!\b(?:al|Fig|Figs|Eq|Eqs|e\.g|i\.e|vs|ca|cf))[.!?]["”’)]?\s+(?=[\p{Lu}\d“"(])/gu;
const SENTENCE_END =
  /(?<!\b(?:al|Fig|Figs|Eq|Eqs|e\.g|i\.e|vs|ca|cf))[.!?]["”’)]?(?=\s|$)|\u2029/u;

// The rest of the sentence around a change, or as much of it as fits.
export const contextAround = (
  text: string,
  start: number,
  end: number,
): { before: string; after: string } => {
  const lead = text.slice(Math.max(0, start - CONTEXT_LENGTH), start);
  const sentenceStart = Math.max(
    lead.lastIndexOf(BREAK) + 1,
    ...[...lead.matchAll(SENTENCE_START)].map(
      (match) => match.index + match[0].length,
    ),
  );
  const tail = text.slice(end, end + CONTEXT_LENGTH);
  const sentenceEnd = SENTENCE_END.exec(tail);
  const isCut = end + CONTEXT_LENGTH < text.length;
  const before = lead.slice(sentenceStart);
  const after =
    sentenceEnd === null
      ? isCut
        ? tail.replace(/\s+\S*$/, '')
        : tail
      : tail.slice(0, sentenceEnd.index + sentenceEnd[0].trimEnd().length);
  return {
    before: `${sentenceStart === 0 && start > CONTEXT_LENGTH ? '…' : ''}${readable(before)}`,
    after: `${readable(after)}${sentenceEnd === null && isCut ? '…' : ''}`,
  };
};

export type DraftItem = Omit<ReviewItem, 'id' | 'order'> & { move?: string };

export const originOf = ({
  isTracked,
  author,
  date,
  move,
}: Pick<ParagraphChange, 'isTracked' | 'author' | 'date' | 'move'>) => ({
  isTracked,
  ...(author === undefined ? {} : { author }),
  ...(date === undefined ? {} : { date }),
  ...(move === undefined ? {} : { move }),
});
