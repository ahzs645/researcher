import { type TextLook } from './insertedMarkdown';
import { type PrintedSpan } from './wordReviewTypes';

// From characters of a printed paragraph to characters of its source.

const isSameLook = (first: TextLook, second: TextLook): boolean =>
  first.bold === second.bold &&
  first.italic === second.italic &&
  first.script === second.script;

const spanAt = (
  spans: PrintedSpan[],
  position: number,
): PrintedSpan | undefined =>
  spans.find(
    ({ printedStart, printedEnd }) =>
      printedStart <= position && position < printedEnd,
  );

const isPlainRun = (span: PrintedSpan): boolean =>
  span.kind === 'TEXT' &&
  span.printedEnd - span.printedStart === span.sourceEnd - span.sourceStart;

// The source just before (or after) the printed character at this position.
const sourceEdge = (
  spans: PrintedSpan[],
  position: number,
  edge: 'START' | 'END',
): number | undefined => {
  const span = spanAt(spans, position);
  if (span === undefined) return undefined;
  if (!isPlainRun(span)) {
    return edge === 'START' ? span.sourceStart : span.sourceEnd;
  }
  const offset = position - span.printedStart;
  return span.sourceStart + offset + (edge === 'START' ? 0 : 1);
};

export type InsertionPlace = { at: number; surroundings: TextLook };

// Where new text goes in the source. Between two words that look different
// there is markup, and the new text belongs with the side it looks like.
export const insertionPlace = (
  spans: PrintedSpan[],
  block: { start: number; end: number },
  position: number,
  look: TextLook | undefined,
  lookAt: (position: number) => TextLook,
): InsertionPlace => {
  const plain: TextLook = { bold: false, italic: false };
  const before =
    position > 0 ? sourceEdge(spans, position - 1, 'END') : undefined;
  const after = sourceEdge(spans, position, 'START');
  if (before === undefined && after === undefined) {
    return { at: block.end, surroundings: plain };
  }
  if (before === undefined) {
    const next = lookAt(position);
    return look === undefined || isSameLook(look, next)
      ? { at: after as number, surroundings: next }
      : { at: Math.min(block.start, after as number), surroundings: plain };
  }
  const previous = lookAt(position - 1);
  if (after === undefined) {
    return look === undefined || isSameLook(look, previous)
      ? { at: before, surroundings: previous }
      : { at: block.end, surroundings: plain };
  }
  if (before === after) return { at: before, surroundings: previous };
  const next = lookAt(position);
  if (look === undefined || isSameLook(look, previous)) {
    return { at: before, surroundings: previous };
  }
  return isSameLook(look, next)
    ? { at: after, surroundings: next }
    : { at: before, surroundings: previous };
};

const MARKER = /<\/?(?:sup|sub|u)>|\]\([^)\n]*\)|\*{1,3}|_{1,3}|~~|[~^[`]/gi;

const closerOf = (marker: string): string | undefined => {
  if (/^<[^/]/.test(marker)) return marker.replace('<', '</').toLowerCase();
  if (marker === '[') return '](';
  return undefined;
};

// Markup inside a removed stretch that belongs to text outside it: the end of
// a bold run whose start stays, or the start of one whose end stays.
const strandedMarkup = (
  source: string,
  gaps: Array<{ start: number; end: number }>,
  blockStart: number,
): { closers: string; openers: string } => {
  const open: string[] = [];
  let closers = '';
  const countBefore = (marker: string, position: number): number =>
    source.slice(blockStart, position).split(marker).length - 1;
  for (const { start, end } of gaps) {
    for (const match of source.slice(start, end).matchAll(MARKER)) {
      const marker = match[0];
      const last = open[open.length - 1];
      const lastCloser = last === undefined ? undefined : closerOf(last);
      const closesLast =
        last !== undefined &&
        (lastCloser === undefined
          ? marker === last
          : marker.toLowerCase().startsWith(lastCloser));
      if (closesLast) {
        open.pop();
        continue;
      }
      const isCloser =
        marker.startsWith('</') ||
        marker.startsWith('](') ||
        (closerOf(marker) === undefined &&
          countBefore(marker, start + match.index) % 2 === 1);
      if (isCloser) closers += marker;
      else open.push(marker);
    }
  }
  return { closers, openers: open.join('') };
};

const PAIRS: Array<[string, string]> = [
  ['***', '***'],
  ['**', '**'],
  ['*', '*'],
  ['_', '_'],
  ['~~', '~~'],
  ['<sup>', '</sup>'],
  ['<sub>', '</sub>'],
  ['<u>', '</u>'],
  ['^', '^'],
  ['~', '~'],
];

export type RemovedRange = {
  start: number;
  end: number;
  closers: string;
  openers: string;
};

export const removedRange = (
  source: string,
  spans: PrintedSpan[],
  block: { start: number; end: number },
  printedStart: number,
  printedEnd: number,
  isReplaced: boolean,
): RemovedRange | undefined => {
  const start = sourceEdge(spans, printedStart, 'START');
  const end = sourceEdge(spans, printedEnd - 1, 'END');
  if (start === undefined || end === undefined || end < start) return undefined;
  const inside = spans.filter(
    (span) => span.sourceStart < end && start < span.sourceEnd,
  );
  const gaps: Array<{ start: number; end: number }> = [];
  inside.slice(1).forEach((span, index) => {
    const gapStart = inside[index].sourceEnd;
    if (span.sourceStart > gapStart) {
      gaps.push({ start: gapStart, end: span.sourceStart });
    }
  });
  const range = { start, end, ...strandedMarkup(source, gaps, block.start) };
  if (isReplaced || range.closers.length + range.openers.length > 0) {
    return range;
  }
  // Nothing is left between the marks around it, so they go as well.
  let hasGrown = true;
  while (hasGrown) {
    hasGrown = false;
    for (const [opening, closing] of PAIRS) {
      if (
        range.start - opening.length >= block.start &&
        source.slice(range.start - opening.length, range.start) === opening &&
        source.startsWith(closing, range.end)
      ) {
        range.start -= opening.length;
        range.end += closing.length;
        hasGrown = true;
        break;
      }
    }
  }
  return range;
};
