import { diffSequences, listReplacements } from './researchHistorySequenceDiff';

export type TextDiffPart = {
  kind: 'SAME' | 'ADDED' | 'REMOVED';
  text: string;
};

export type TextDiffBlock =
  | { kind: 'SAME'; paragraphs: string[] }
  | { kind: 'CHANGED'; parts: TextDiffPart[] };

// A citation, a cross-reference, a placed asset and an equation each change as
// a whole, never halfway through their key. So does a number, sign and decimals
// included: 4.90 made 5.10 is not a new 5 and a new 10.
const WORD =
  /\[\[[^\]\n]*\]\]|\[[^\]\n]*[@#][^\]\n]*\]|\$[^$\n]+\$|(?:(?<![\p{L}\p{N}_])[−-])?\d+(?:[.,]\d+)*[\p{L}\p{N}_'’]*|[\p{L}\p{N}_'’]+|\s+|[^\s]/gu;

const EMBEDDED_DATA = /data:([\w.+-]+\/[\w.+-]+)[^,\s)]*,[^\s)"']{200,}/g;

// An image pasted into the text would bury the words around it.
export const shortenEmbeddedData = (text: string): string =>
  text.replace(
    EMBEDDED_DATA,
    (data, mimeType: string) =>
      `[embedded ${mimeType}, ${Math.round(data.length / 1024)} KB]`,
  );

const splitWords = (text: string): string[] => text.match(WORD) ?? [];

const countWords = (text: string): number =>
  splitWords(text).filter((word) => word.trim().length > 0).length;

// Under a third in common, crossed-out and new words mixed together are harder
// to read than the old text followed by the new.
const LEAST_SHARED_WORDS = 1 / 3;

export const diffWords = (before: string, after: string): TextDiffPart[] => {
  const changes = diffSequences(splitWords(before), splitWords(after));
  const parts: TextDiffPart[] = [];
  let removed = '';
  let added = '';
  const flush = () => {
    if (removed.length > 0) parts.push({ kind: 'REMOVED', text: removed });
    if (added.length > 0) parts.push({ kind: 'ADDED', text: added });
    removed = '';
    added = '';
  };
  changes.forEach(({ kind, items }, index) => {
    const text = items.join('');
    if (kind === 'REMOVED') removed += text;
    else if (kind === 'ADDED') added += text;
    else if (
      text.trim().length === 0 &&
      removed.length + added.length > 0 &&
      index < changes.length - 1
    ) {
      // Only a space between two changed words: read them as one change.
      removed += text;
      added += text;
    } else {
      flush();
      parts.push({ kind: 'SAME', text });
    }
  });
  flush();

  const shared = parts
    .filter(({ kind }) => kind === 'SAME')
    .reduce((sum, { text }) => sum + countWords(text), 0);
  const longest = Math.max(countWords(before), countWords(after));
  if (
    before.length > 0 &&
    after.length > 0 &&
    longest > 3 &&
    shared / longest < LEAST_SHARED_WORDS
  ) {
    return [
      { kind: 'REMOVED', text: before },
      { kind: 'ADDED', text: after },
    ];
  }
  return parts;
};

export const diffText = (before: string, after: string): TextDiffBlock[] => {
  const paragraphsOf = (text: string) =>
    text.length === 0
      ? []
      : shortenEmbeddedData(text.replace(/\r\n?/g, '\n')).split('\n');
  const changes = diffSequences(paragraphsOf(before), paragraphsOf(after));
  const blocks: TextDiffBlock[] = [];
  let index = 0;
  while (index < changes.length) {
    const change = changes[index];
    if (change.kind === 'SAME') {
      blocks.push({ kind: 'SAME', paragraphs: change.items });
      index += 1;
      continue;
    }
    const run = [];
    while (index < changes.length && changes[index].kind !== 'SAME') {
      run.push(changes[index]);
      index += 1;
    }
    for (const { removed, added } of listReplacements(run)) {
      if (removed.length === added.length) {
        removed.forEach((paragraph, position) =>
          blocks.push({
            kind: 'CHANGED',
            parts: diffWords(paragraph, added[position]),
          }),
        );
      } else {
        blocks.push({
          kind: 'CHANGED',
          parts: diffWords(removed.join('\n'), added.join('\n')),
        });
      }
    }
  }
  return blocks;
};

export const countChangedWords = (
  before: string,
  after: string,
): { added: number; removed: number } => {
  const total = { added: 0, removed: 0 };
  for (const block of diffText(before, after)) {
    if (block.kind === 'SAME') continue;
    for (const { kind, text } of block.parts) {
      if (kind === 'ADDED') total.added += countWords(text);
      if (kind === 'REMOVED') total.removed += countWords(text);
    }
  }
  return total;
};
