import { protectMarkdownMath } from '@/local-db/research/manuscript/manuscriptMathProtection';
import { manuscriptNoteAt } from '@/local-db/research/manuscript/manuscriptNotes';

// A passage that prints only while its group is on:
//
//   [[option:group/passage]]words while off[[with]]the passage[[/option]]
//
// The words before `[[with]]` stand in for the passage and may be empty.
// `[[option:group/passage]]` alone, or around words without a `[[with]]`, only
// marks the place: that is how a draft kept in plain files writes it, with the
// passage itself somewhere else. Passages can stand inside one another.

export const OPTION_OPEN_RE = /^\[\[option:([\w-]+)\/([\w-]+)\]\]/;
export const OPTION_WITH = '[[with]]';
export const OPTION_CLOSE = '[[/option]]';

export const optionOpenMarker = (group: string, passage: string): string =>
  `[[option:${group}/${passage}]]`;

export type OptionToken =
  | { kind: 'open'; group: string; passage: string; source: string }
  | { kind: 'with'; source: string }
  | { kind: 'close'; source: string };

export const optionTokenAt = (
  source: string,
  index: number,
): OptionToken | undefined => {
  if (!source.startsWith('[[', index)) return undefined;
  if (source.startsWith(OPTION_WITH, index)) {
    return { kind: 'with', source: OPTION_WITH };
  }
  if (source.startsWith(OPTION_CLOSE, index)) {
    return { kind: 'close', source: OPTION_CLOSE };
  }
  const match = OPTION_OPEN_RE.exec(source.slice(index, index + 200));
  return match === null
    ? undefined
    : {
        kind: 'open',
        group: match[1],
        passage: match[2],
        source: match[0],
      };
};

type PlacedToken = OptionToken & { start: number; end: number };

const scanOptionTokens = (markdown: string): PlacedToken[] => {
  const tokens: PlacedToken[] = [];
  if (!markdown.includes('[[')) return tokens;
  protectMarkdownMath(
    markdown,
    (math) => math,
    (source, index) => {
      const note = manuscriptNoteAt(source, index);
      if (note !== undefined) {
        return { text: note.source, length: note.source.length };
      }
      const token = optionTokenAt(source, index);
      if (token === undefined) return undefined;
      tokens.push({ ...token, start: index, end: index + token.source.length });
      return { text: token.source, length: token.source.length };
    },
  );
  return tokens;
};

export type OptionalPassage = {
  group: string;
  passage: string;
  // Where it starts and ends in the text, its marks included.
  start: number;
  end: number;
  // Printed while the group is off.
  replacement: string;
  // Undefined where only the place is marked.
  words: string | undefined;
};

// The marks of one passage. Without a `[[/option]]` of its own it is either
// the bare mark of a place, or a passage that lacks its end.
export type OptionPair<TToken> = {
  open: TToken;
  with?: TToken;
  close?: TToken;
};

// Which marks belong together. The editor asks this of the marks in its
// document, so it dims exactly what is left out in print.
export const pairOptionTokens = <TToken extends { kind: OptionToken['kind'] }>(
  tokens: TToken[],
): { pairs: OptionPair<TToken>[]; strays: TToken[] } => {
  const pairs: OptionPair<TToken>[] = [];
  const strays: TToken[] = [];
  const openPairs: OptionPair<TToken>[] = [];
  for (const token of tokens) {
    if (token.kind === 'open') {
      const pair = { open: token };
      pairs.push(pair);
      openPairs.push(pair);
      continue;
    }
    const current = openPairs.at(-1);
    if (
      current === undefined ||
      (token.kind === 'with' && current.with !== undefined)
    ) {
      strays.push(token);
      continue;
    }
    current[token.kind] = token;
    if (token.kind === 'close') openPairs.pop();
  }
  return { pairs, strays };
};

export type OptionStructure = {
  passages: OptionalPassage[];
  // Marks that belong to nothing.
  strays: { start: number; end: number; source: string }[];
  // Passages without an end, which stop at their paragraph.
  unclosed: OptionalPassage[];
};

const paragraphEnd = (markdown: string, from: number): number => {
  const blank = markdown.slice(from).search(/\n[ \t]*\n/);
  return blank < 0 ? markdown.length : from + blank;
};

export const readOptionalPassages = (markdown: string): OptionStructure => {
  const { pairs, strays } = pairOptionTokens(scanOptionTokens(markdown));
  const unclosed: OptionalPassage[] = [];
  const passages = pairs.flatMap((pair): OptionalPassage[] => {
    const { open, with: withToken, close } = pair;
    if (open.kind !== 'open') return [];
    // The bare mark of a place ends where it starts.
    const contentEnd =
      close?.start ??
      (withToken === undefined
        ? open.end
        : paragraphEnd(markdown, withToken.end));
    const passage = {
      group: open.group,
      passage: open.passage,
      start: open.start,
      end: close?.end ?? contentEnd,
      replacement: markdown.slice(open.end, withToken?.start ?? contentEnd),
      words:
        withToken === undefined
          ? undefined
          : markdown.slice(withToken.end, contentEnd),
    };
    if (withToken !== undefined && close === undefined) unclosed.push(passage);
    return [passage];
  });
  return { passages, strays, unclosed };
};

// Stand in for what was taken out until the space around it is tidied.
const GONE = '\u0000';
const MARK = '\u0001';

// oxlint-disable-next-line no-control-regex
const HAS_STAND_IN_RE = /[\u0000\u0001]/;
// oxlint-disable-next-line no-control-regex
const STAND_INS_RE = /[\u0000\u0001]/g;
// A list item, heading or quotation with nothing in it.
export const EMPTY_LINE_RE = /^\s*(?:[-*+]|\d+[.)]|#{1,6}|>)?\s*$/;

const tidyLine = (line: string): string =>
  line
    // At the start of a line the space after it goes, elsewhere the one before.
    // oxlint-disable-next-line no-control-regex
    .replace(/^([ \t]*)\u0000+[ \t]*/, '$1')
    // oxlint-disable-next-line no-control-regex
    .replace(/[ \t]+\u0000+(?=[\p{L}\p{N}])/gu, ' ')
    // oxlint-disable-next-line no-control-regex
    .replace(/[ \t]+\u0000+/g, '')
    .replace(STAND_INS_RE, '');

const tidy = (text: string): string => {
  const lines: string[] = [];
  let isAfterGap = false;
  for (const line of text.split('\n')) {
    if (HAS_STAND_IN_RE.test(line)) {
      // A line that held nothing else goes with it.
      if (EMPTY_LINE_RE.test(line.replace(STAND_INS_RE, ''))) {
        isAfterGap = true;
        continue;
      }
      lines.push(tidyLine(line));
      isAfterGap = false;
      continue;
    }
    // One blank line between paragraphs is enough where one was taken out.
    if (
      isAfterGap &&
      line.trim() === '' &&
      (lines.length === 0 || lines.at(-1)?.trim() === '')
    ) {
      continue;
    }
    lines.push(line);
    isAfterGap = false;
  }
  if (isAfterGap) {
    while (lines.at(-1)?.trim() === '') lines.pop();
  }
  return lines.join('\n');
};

export type OptionalPassageUse = {
  group: string;
  passage: string;
  isOn: boolean;
  // Undefined where the text only marks the place.
  words: string | undefined;
};

export type AppliedPassages = {
  text: string;
  uses: OptionalPassageUse[];
  hasStrayMarks: boolean;
  unclosed: string[];
};

// What the text holds and does not print: a mark, or the words of the side that
// is not chosen. `isGap` where nothing at all is left in its place, so the
// space around it is closed up.
export type HiddenRange = { start: number; end: number; isGap: boolean };

type AppliedRanges = {
  hidden: HiddenRange[];
  uses: OptionalPassageUse[];
  structure: OptionStructure;
};

const applyToRanges = (
  source: string,
  isGroupOn: (group: string) => boolean,
): AppliedRanges => {
  const structure = readOptionalPassages(source);
  const { passages, strays } = structure;
  const uses: OptionalPassageUse[] = [];

  // Passages inside one another included.
  const hiddenIn = (start: number, end: number): HiddenRange[] => {
    const ranges: HiddenRange[] = [];
    let index = start;
    while (index < end) {
      const stray = strays.find((mark) => mark.start === index);
      if (stray !== undefined) {
        ranges.push({ start: index, end: stray.end, isGap: false });
        index = stray.end;
        continue;
      }
      const passage = passages.find((candidate) => candidate.start === index);
      if (passage === undefined) {
        index = Math.min(
          end,
          ...strays.map((mark) => mark.start).filter((place) => place > index),
          ...passages
            .map((candidate) => candidate.start)
            .filter((place) => place > index),
        );
        continue;
      }
      const isOn = isGroupOn(passage.group);
      uses.push({
        group: passage.group,
        passage: passage.passage,
        isOn,
        words: passage.words,
      });
      const openEnd =
        index + optionOpenMarker(passage.group, passage.passage).length;
      const replacementEnd = openEnd + passage.replacement.length;
      const [shownStart, shownEnd] =
        isOn && passage.words !== undefined
          ? [
              replacementEnd + OPTION_WITH.length,
              replacementEnd + OPTION_WITH.length + passage.words.length,
            ]
          : [openEnd, replacementEnd];
      const inside = hiddenIn(shownStart, shownEnd);
      const isEmpty =
        !(isOn && passage.words !== undefined) &&
        removeRanges(source, inside, shownStart, shownEnd).trim() === '';
      if (isEmpty) {
        ranges.push({ start: index, end: passage.end, isGap: true });
      } else {
        ranges.push(
          { start: index, end: shownStart, isGap: false },
          ...inside,
          ...(passage.end > shownEnd
            ? [{ start: shownEnd, end: passage.end, isGap: false }]
            : []),
        );
      }
      index = passage.end;
    }
    return ranges;
  };
  return { hidden: hiddenIn(0, source.length), uses, structure };
};

const removeRanges = (
  source: string,
  ranges: { start: number; end: number }[],
  start: number,
  end: number,
): string => {
  let output = '';
  let index = start;
  for (const range of ranges) {
    output += source.slice(index, range.start);
    index = range.end;
  }
  return output + source.slice(index, end);
};

// Where the stored text says something the print does not. Whoever has to find
// printed words in the stored text again looks past these.
export const hiddenPassageRanges = (
  markdown: string,
  isGroupOn: (group: string) => boolean,
): HiddenRange[] =>
  markdown.includes('[[') ? applyToRanges(markdown, isGroupOn).hidden : [];

// The text as it prints. A group nobody defined counts as off: material set
// aside must not come back because its group was deleted.
export const applyOptionalPassages = (
  markdown: string,
  isGroupOn: (group: string) => boolean,
): AppliedPassages => {
  // oxlint-disable-next-line no-control-regex
  const source = markdown.replace(/[\u0000\u0001]/g, '');
  const {
    hidden,
    uses,
    structure: { passages, strays, unclosed },
  } = applyToRanges(source, isGroupOn);
  if (passages.length === 0 && strays.length === 0) {
    return { text: markdown, uses: [], hasStrayMarks: false, unclosed: [] };
  }
  let output = '';
  let index = 0;
  for (const { start, end, isGap } of hidden) {
    output += source.slice(index, start) + (isGap ? GONE : MARK);
    index = end;
  }
  return {
    text: tidy(output + source.slice(index)),
    uses,
    hasStrayMarks: strays.length > 0,
    unclosed: unclosed.map(({ group, passage }) => `${group}/${passage}`),
  };
};

// Puts passages kept in files of their own where the text marks their place.
export const fillOptionalPassages = (
  markdown: string,
  // `group/passage` to its text.
  words: Readonly<Record<string, string>>,
): string => {
  let text = markdown;
  // From the end, so the places found earlier stay right.
  for (const passage of readOptionalPassages(markdown).passages.reverse()) {
    const found = words[`${passage.group}/${passage.passage}`];
    if (passage.words !== undefined || found === undefined) continue;
    const isBlock = found.trim().includes('\n\n');
    text = `${text.slice(0, passage.start)}${optionOpenMarker(passage.group, passage.passage)}${passage.replacement}${OPTION_WITH}${isBlock ? `\n\n${found.trim()}\n\n` : found.trim()}${OPTION_CLOSE}${text.slice(passage.end)}`;
  }
  return text;
};
