import {
  scanCitationTokens,
  type KnownCitationKeys,
} from '@/local-db/research/manuscript/manuscriptCitationTokens';
import { PANDOC_SCRIPT } from '@/local-db/research/manuscript/manuscriptInlineMath';
import { protectMarkdownMath } from '@/local-db/research/manuscript/manuscriptMathProtection';

import { HIDDEN } from './hiddenText';
import { findValueNames } from './valueTokens';
import { type LiveKind } from './wordReviewTypes';

// The source of one block, cut into what prints as itself, what may be markup
// and what prints as something else.
export type SourceToken =
  | {
      kind: 'CHARACTER';
      text: string;
      start: number;
      end: number;
      // May print nothing: an asterisk is either a sign or emphasis, and only
      // the printed text says which.
      isOptional: boolean;
    }
  | { kind: 'MARKUP'; start: number; end: number }
  | {
      kind: 'LIVE';
      live: LiveKind;
      start: number;
      end: number;
      // How it was printed, where that is known.
      expected?: string;
    };

type LiveRange = { live: LiveKind; start: number; end: number };

const CROSS_REFERENCE = /\[#[^\]\s]+\]/g;
const NOTE = /<!--[\s\S]*?-->/g;
const MARKUP =
  /<\/?(?:sup|sub|u|b|i|em|strong|br)\s*\/?>|\]\((?:<[^>\n]*>|[^()\s]*(?:\([^()\s]*\)[^()\s]*)*)(?:\s+"[^"\n]*")?\)|\\(?=\n)|&(?:#x?[\da-f]+|[a-z]+);/giy;
const OPTIONAL = /[*_`~^[\]<>\\!#|]/;
const ESCAPED = /\\[!-/:-@[-`{-~]/y;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
};

const decodeEntity = (entity: string): string | undefined => {
  const name = entity.slice(1, -1).toLowerCase();
  if (!name.startsWith('#')) return ENTITIES[name];
  const code = name.startsWith('#x')
    ? parseInt(name.slice(2), 16)
    : parseInt(name.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : undefined;
};

// Every live part of a text, in order and without overlap.
export const findLiveRanges = (
  source: string,
  knownKeys: KnownCitationKeys,
): LiveRange[] => {
  const ranges: LiveRange[] = [];
  const add = (live: LiveKind, start: number, end: number) => {
    if (!ranges.some((range) => start < range.end && range.start < end)) {
      ranges.push({ live, start, end });
    }
  };
  for (const match of source.matchAll(NOTE)) {
    add('NOTE', match.index, match.index + match[0].length);
  }
  let searchFrom = 0;
  protectMarkdownMath(source, (math) => {
    const start = source.indexOf(math, searchFrom);
    if (start >= 0) {
      add('EQUATION', start, start + math.length);
      searchFrom = start + math.length;
    }
    return math;
  });
  for (const { start, end } of scanCitationTokens(source, knownKeys)) {
    add('CITATION', start, end);
  }
  for (const match of source.matchAll(CROSS_REFERENCE)) {
    add('CROSS_REFERENCE', match.index, match.index + match[0].length);
  }
  for (const { start, end } of findValueNames(source)) add('VALUE', start, end);
  return ranges.sort((first, second) => first.start - second.start);
};

export const tokenizeSource = (
  source: string,
  range: { start: number; end: number },
  liveRanges: LiveRange[],
): SourceToken[] => {
  const tokens: SourceToken[] = [];
  const scripts = new Set<number>();
  for (const match of source
    .slice(range.start, range.end)
    .matchAll(PANDOC_SCRIPT)) {
    scripts.add(range.start + match.index);
    scripts.add(range.start + match.index + match[0].length - 1);
  }
  let index = range.start;
  while (index < range.end) {
    const live = liveRanges.find(
      ({ start, end }) => start <= index && index < end,
    );
    if (live !== undefined) {
      const end = Math.min(live.end, range.end);
      tokens.push({ kind: 'LIVE', live: live.live, start: index, end });
      index = end;
      continue;
    }
    if (source[index] === HIDDEN) {
      const start = index;
      while (index < range.end && source[index] === HIDDEN) index += 1;
      tokens.push({ kind: 'MARKUP', start, end: index });
      continue;
    }
    MARKUP.lastIndex = index;
    const markup = MARKUP.exec(source)?.[0];
    if (markup !== undefined && index + markup.length <= range.end) {
      const end = index + markup.length;
      const decoded = markup.startsWith('&') ? decodeEntity(markup) : undefined;
      if (decoded !== undefined) {
        tokens.push({
          kind: 'CHARACTER',
          text: decoded,
          start: index,
          end,
          isOptional: false,
        });
        index = end;
        continue;
      }
      if (/^<br/i.test(markup)) {
        tokens.push({
          kind: 'CHARACTER',
          text: '\n',
          start: index,
          end,
          isOptional: true,
        });
        index = end;
        continue;
      }
      if (!markup.startsWith('&')) {
        tokens.push({ kind: 'MARKUP', start: index, end });
        index = end;
        continue;
      }
    }
    ESCAPED.lastIndex = index;
    if (ESCAPED.test(source) && index + 2 <= range.end) {
      tokens.push({
        kind: 'CHARACTER',
        text: source[index + 1],
        start: index,
        end: index + 2,
        isOptional: false,
      });
      index += 2;
      continue;
    }
    const character = String.fromCodePoint(source.codePointAt(index) ?? 0);
    tokens.push({
      kind: 'CHARACTER',
      text: character,
      start: index,
      end: index + character.length,
      isOptional:
        scripts.has(index) ||
        OPTIONAL.test(character) ||
        // Runs of spaces and line ends print as one space or none.
        /\s/.test(character),
    });
    index += character.length;
  }
  return tokens;
};
