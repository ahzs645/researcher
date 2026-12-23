import { diffSequences } from '@/local-db/research/history/researchHistorySequenceDiff';

// One place where two texts differ, in characters of each.
export type TextHunk = {
  beforeStart: number;
  beforeEnd: number;
  afterStart: number;
  afterEnd: number;
};

const WORD =
  /\[\[[^\]\n]*\]\]|\[[^\]\n]*[@#][^\]\n]*\]|\{\{[^{}\n]*\}\}|\$[^$\n]+\$|[\p{L}\p{N}_]+|\s+|[^\s]/gu;
const LINE = /[^\n]*\n|[^\n]+$/g;

const listHunks = (
  before: string[],
  after: string[],
  beforeStart: number,
  afterStart: number,
): TextHunk[] => {
  const hunks: TextHunk[] = [];
  let beforeAt = beforeStart;
  let afterAt = afterStart;
  let open: TextHunk | undefined;
  for (const { kind, items } of diffSequences(before, after)) {
    const length = items.reduce((sum, item) => sum + item.length, 0);
    if (kind === 'SAME') {
      open = undefined;
      beforeAt += length;
      afterAt += length;
      continue;
    }
    if (open === undefined) {
      open = {
        beforeStart: beforeAt,
        beforeEnd: beforeAt,
        afterStart: afterAt,
        afterEnd: afterAt,
      };
      hunks.push(open);
    }
    if (kind === 'REMOVED') {
      beforeAt += length;
      open.beforeEnd = beforeAt;
    } else {
      afterAt += length;
      open.afterEnd = afterAt;
    }
  }
  return hunks;
};

// Word by word, but line by line first: a long text with a few changes would
// otherwise reach the limit of the comparison.
export const diffIntoHunks = (before: string, after: string): TextHunk[] => {
  if (before === after) return [];
  return listHunks(
    before.match(LINE) ?? [],
    after.match(LINE) ?? [],
    0,
    0,
  ).flatMap((hunk) =>
    listHunks(
      before.slice(hunk.beforeStart, hunk.beforeEnd).match(WORD) ?? [],
      after.slice(hunk.afterStart, hunk.afterEnd).match(WORD) ?? [],
      hunk.beforeStart,
      hunk.afterStart,
    ),
  );
};

// Where a place in the old text is in the new one. Inside a changed stretch it
// is that stretch's start or end.
export const movePosition = (
  hunks: TextHunk[],
  position: number,
  side: 'START' | 'END',
): number => {
  let shift = 0;
  for (const hunk of hunks) {
    if (
      position < hunk.beforeStart ||
      (position === hunk.beforeStart && side === 'END')
    ) {
      break;
    }
    const isInside =
      position < hunk.beforeEnd ||
      (position === hunk.beforeEnd &&
        side === 'END' &&
        hunk.beforeStart < hunk.beforeEnd);
    if (isInside) return side === 'START' ? hunk.afterStart : hunk.afterEnd;
    if (position === hunk.beforeStart && side === 'START') {
      // Text was put in exactly here; the passage starts after it.
      return hunk.afterEnd;
    }
    shift = hunk.afterEnd - hunk.beforeEnd;
  }
  return position + shift;
};
