import {
  diffSequences,
  type SequenceChange,
} from '@/local-db/research/history/researchHistorySequenceDiff';

// Which paragraph, picture or table row of the old version became which one of
// the new. The Word and the PDF markup both start from this, so they tell the
// same story.

export type AlignedBlock<TBlock> =
  | { kind: 'SAME'; before: TBlock; after: TBlock }
  | { kind: 'CHANGED'; before: TBlock; after: TBlock }
  | { kind: 'REMOVED'; before: TBlock }
  | { kind: 'ADDED'; after: TBlock };

export type BlockReader<TBlock> = {
  // Two blocks with one key need no markup.
  keyOf: (block: TBlock) => string;
  // Only blocks of one kind can turn into each other.
  kindOf: (block: TBlock) => string;
  textOf: (block: TBlock) => string;
  // What two blocks of this kind have in common before their words are read:
  // a picture that took the place of another one shares no words with it.
  baseSimilarity?: (kind: string) => number;
};

const LEAST_SIMILARITY = 0.35;
// Past this, comparing each with each takes long, and so much was rewritten
// that pairing would say little.
const MOST_COMPARISONS = 250_000;

// Below this, words that happen to recur would be left standing between
// crossed-out ones.
const LEAST_KEPT = 0.25;

const WORD = /[\p{L}\p{N}]+/gu;

const countedWords = (text: string): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const word of text.toLowerCase().match(WORD) ?? []) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return counts;
};

const totalOf = (counts: Map<string, number>): number =>
  [...counts.values()].reduce((sum, count) => sum + count, 0);

const wordSimilarity = (
  before: Map<string, number>,
  after: Map<string, number>,
): number => {
  const total = totalOf(before) + totalOf(after);
  if (total === 0) return 1;
  let shared = 0;
  for (const [word, count] of before) {
    shared += Math.min(count, after.get(word) ?? 0);
  }
  return (2 * shared) / total;
};

// The pairs, in order, that keep the most words in place.
const pairChanged = <TBlock>(
  removed: TBlock[],
  added: TBlock[],
  { kindOf, textOf, baseSimilarity }: BlockReader<TBlock>,
): AlignedBlock<TBlock>[] => {
  const separate = (): AlignedBlock<TBlock>[] => [
    ...removed.map((before) => ({ kind: 'REMOVED' as const, before })),
    ...added.map((after) => ({ kind: 'ADDED' as const, after })),
  ];
  if (
    removed.length === 0 ||
    added.length === 0 ||
    removed.length * added.length > MOST_COMPARISONS
  ) {
    return separate();
  }
  const removedWords = removed.map((block) => countedWords(textOf(block)));
  const addedWords = added.map((block) => countedWords(textOf(block)));
  const similarity = (row: number, column: number): number => {
    const kind = kindOf(removed[row]);
    if (kind !== kindOf(added[column])) return 0;
    const base = baseSimilarity?.(kind) ?? 0;
    const value =
      base + (1 - base) * wordSimilarity(removedWords[row], addedWords[column]);
    return value >= LEAST_SIMILARITY ? value : 0;
  };
  // Best total for what follows each pair of positions.
  const width = added.length + 1;
  const best = new Float64Array((removed.length + 1) * width);
  const scores = new Float64Array(removed.length * added.length);
  for (let row = removed.length - 1; row >= 0; row -= 1) {
    for (let column = added.length - 1; column >= 0; column -= 1) {
      const score = similarity(row, column);
      scores[row * added.length + column] = score;
      best[row * width + column] = Math.max(
        best[(row + 1) * width + column],
        best[row * width + column + 1],
        score > 0 ? score + best[(row + 1) * width + column + 1] : 0,
      );
    }
  }
  const aligned: AlignedBlock<TBlock>[] = [];
  let row = 0;
  let column = 0;
  while (row < removed.length || column < added.length) {
    const score =
      row < removed.length && column < added.length
        ? scores[row * added.length + column]
        : 0;
    if (
      score > 0 &&
      best[row * width + column] ===
        score + best[(row + 1) * width + column + 1]
    ) {
      aligned.push({
        kind: 'CHANGED',
        before: removed[row],
        after: added[column],
      });
      row += 1;
      column += 1;
    } else if (
      row < removed.length &&
      (column >= added.length ||
        best[row * width + column] === best[(row + 1) * width + column])
    ) {
      aligned.push({ kind: 'REMOVED', before: removed[row] });
      row += 1;
    } else {
      aligned.push({ kind: 'ADDED', after: added[column] });
      column += 1;
    }
  }
  return aligned;
};

export const alignBlocks = <TBlock>(
  before: TBlock[],
  after: TBlock[],
  reader: BlockReader<TBlock>,
): AlignedBlock<TBlock>[] => {
  const aligned: AlignedBlock<TBlock>[] = [];
  let beforeIndex = 0;
  let removed: TBlock[] = [];
  let added: TBlock[] = [];
  const flush = () => {
    aligned.push(...pairChanged(removed, added, reader));
    removed = [];
    added = [];
  };
  for (const { kind, items } of diffSequences(before, after, reader.keyOf)) {
    if (kind === 'REMOVED') removed = removed.concat(items);
    else if (kind === 'ADDED') added = added.concat(items);
    else {
      flush();
      for (const item of items) {
        aligned.push({
          kind: 'SAME',
          before: before[beforeIndex],
          after: item,
        });
        beforeIndex += 1;
      }
    }
    if (kind === 'REMOVED') beforeIndex += items.length;
  }
  flush();
  return aligned;
};

export type InlinePart<TToken> = {
  kind: SequenceChange<TToken>['kind'];
  tokens: TToken[];
};

// The changed pieces of one paragraph. A space or a mark between two changed
// words belongs to the change: “7.2 [6.1, 8.4]” crossed out as one reads
// better than three numbers between brackets that stayed.
export const diffInline = <TToken>(
  before: TToken[],
  after: TToken[],
  {
    keyOf,
    isBlank,
    isFiller,
  }: {
    keyOf: (token: TToken) => string;
    isBlank: (token: TToken) => boolean;
    isFiller: (token: TToken) => boolean;
  },
): InlinePart<TToken>[] => {
  const changes = diffSequences(before, after, keyOf);
  const parts: InlinePart<TToken>[] = [];
  let removed: TToken[] = [];
  let added: TToken[] = [];
  const flush = () => {
    if (removed.length > 0) parts.push({ kind: 'REMOVED', tokens: removed });
    if (added.length > 0) parts.push({ kind: 'ADDED', tokens: added });
    removed = [];
    added = [];
  };
  changes.forEach(({ kind, items }, index) => {
    if (kind === 'REMOVED') removed = removed.concat(items);
    else if (kind === 'ADDED') added = added.concat(items);
    else if (
      removed.length > 0 &&
      added.length > 0 &&
      index < changes.length - 1 &&
      items.every(isFiller)
    ) {
      removed = removed.concat(items);
      added = added.concat(items);
    } else {
      flush();
      parts.push({ kind: 'SAME', tokens: items });
    }
  });
  flush();
  const written = (tokens: TToken[]) =>
    tokens.filter((token) => !isBlank(token)).length;
  const kept = parts
    .filter(({ kind }) => kind === 'SAME')
    .reduce((sum, { tokens }) => sum + written(tokens), 0);
  const longest = Math.max(written(before), written(after));
  return before.length > 0 &&
    after.length > 0 &&
    longest > 3 &&
    kept / longest < LEAST_KEPT
    ? [
        { kind: 'REMOVED', tokens: before },
        { kind: 'ADDED', tokens: after },
      ]
    : parts;
};

// Marks and spaces alone say nothing between two changes. Equations and raised
// text, which travel between invisible characters, do.
export const isFillerText = (text: string): boolean =>
  !/[\p{L}\p{N}\uE000-\uF8FF\u2061-\u2064\u200B-\u200D\u2060]/u.test(text);

// Words, numbers, runs of space, and single marks: what a change is counted
// in. A number changes as a whole: “4.26” to “4.31”, not “26” to “31”.
export const INLINE_PIECES =
  /\d+(?:[.,]\d+)+|[\p{L}\p{N}\p{M}_'’]+|\s+|[^\s]/gu;
