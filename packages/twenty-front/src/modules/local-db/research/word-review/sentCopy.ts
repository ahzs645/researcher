import { type ReviewParagraph } from 'document-kit/word-review';

import { alignPrintedText } from './printedAlignment';
import {
  listExpectedParagraphs,
  type ExpectedItem,
  type ExpectedParagraph,
} from './expectedParagraphs';
import { type SourceToken } from './sourceTokens';
import {
  type PrintedLook,
  type PrintedSpan,
  type SentCopy,
  type SentParagraph,
} from './wordReviewTypes';
import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';

type PrintedItem =
  | { kind: 'PARAGRAPH'; paragraph: ReviewParagraph; text: string }
  | { kind: 'TABLE'; cells: ReviewParagraph[] };

const textOf = ({ pieces }: ReviewParagraph): string =>
  pieces.map(({ text }) => text).join('');

export const looksOf = ({ pieces }: ReviewParagraph): PrintedLook[] => {
  const looks: PrintedLook[] = [];
  let offset = 0;
  for (const { text, format } of pieces) {
    if (format.bold || format.italic || format.script !== undefined) {
      looks.push({ start: offset, end: offset + text.length, ...format });
    }
    offset += text.length;
  }
  return looks;
};

export const equationLetters = (math: string): string =>
  [...math.matchAll(/<m:t(?:\s[^>]*)?>([^<]*)<\/m:t>/g)]
    .map((match) => match[1])
    .join('')
    .replace(/\s+/g, '');

export const equationsOf = ({
  pieces,
}: ReviewParagraph): SentParagraph['equations'] => {
  let at = 0;
  return pieces.flatMap((piece) => {
    const start = at;
    at += piece.text.length;
    return piece.math === undefined
      ? []
      : [{ at: start, text: equationLetters(piece.math) }];
  });
};

const listPrintedItems = (paragraphs: readonly ReviewParagraph[]) => {
  const items: PrintedItem[] = [];
  let table: number | undefined;
  for (const paragraph of paragraphs) {
    const { place } = paragraph;
    if (place.kind === 'body') {
      table = undefined;
      items.push({ kind: 'PARAGRAPH', paragraph, text: textOf(paragraph) });
      continue;
    }
    const last = items[items.length - 1];
    if (table === place.table && last?.kind === 'TABLE') {
      last.cells.push(paragraph);
    } else items.push({ kind: 'TABLE', cells: [paragraph] });
    table = place.table;
  }
  return items;
};

const literalWords = (tokens: SourceToken[]): string[] =>
  (
    tokens
      .map((token) =>
        token.kind === 'CHARACTER' && !token.isOptional ? token.text : ' ',
      )
      .join('')
      .match(/[\p{L}\p{N}]{3,}/gu) ?? []
  ).slice(0, 6);

type Match = {
  expected: number;
  printed: number;
  weight: number;
  paragraphs: Array<{
    printed: ReviewParagraph;
    expected: ExpectedParagraph;
    spans: PrintedSpan[];
  }>;
};

const matchItems = (
  expected: ExpectedItem,
  printed: PrintedItem,
): Match['paragraphs'] | undefined => {
  if (expected.kind === 'PARAGRAPH' && printed.kind === 'PARAGRAPH') {
    const { tokens } = expected.paragraph;
    if (!literalWords(tokens).every((word) => printed.text.includes(word))) {
      return undefined;
    }
    const spans = alignPrintedText(tokens, printed.text);
    return spans === undefined
      ? undefined
      : [
          {
            printed: printed.paragraph,
            expected: expected.paragraph,
            spans,
          },
        ];
  }
  if (expected.kind !== 'TABLE' || printed.kind !== 'TABLE') return undefined;
  const pairs: Match['paragraphs'] = [];
  let missed = 0;
  for (const cell of printed.cells) {
    const { place } = cell;
    const source = expected.cells.find(
      (candidate) =>
        place.kind === 'cell' &&
        candidate.cell?.row === place.row &&
        candidate.cell.column === place.column,
    );
    const spans =
      source === undefined
        ? undefined
        : alignPrintedText(source.tokens, textOf(cell));
    if (source === undefined || spans === undefined) {
      if (textOf(cell).trim().length > 0) missed += 1;
    } else pairs.push({ printed: cell, expected: source, spans });
  }
  return pairs.length > 0 && missed <= printed.cells.length / 10
    ? pairs
    : undefined;
};

// Which printed paragraph is which part of the source: the pairing that
// explains the most text without crossing itself.
const pairItems = (
  expectedItems: ExpectedItem[],
  printedItems: PrintedItem[],
): Match[] => {
  const matches: Match[] = [];
  expectedItems.forEach((expected, expectedIndex) => {
    printedItems.forEach((printed, printedIndex) => {
      const paragraphs = matchItems(expected, printed);
      if (paragraphs === undefined) return;
      const length = paragraphs.reduce(
        (sum, pair) => sum + textOf(pair.printed).length,
        0,
      );
      // Beside a formula alone, its neighbours say which one it is.
      matches.push({
        expected: expectedIndex,
        printed: printedIndex,
        weight: 1 + length,
        paragraphs,
      });
    });
  });
  const best: Array<{ total: number; previous: number }> = [];
  matches.forEach((match, index) => {
    best[index] = { total: match.weight, previous: -1 };
    for (let other = 0; other < index; other += 1) {
      if (
        matches[other].expected < match.expected &&
        matches[other].printed < match.printed &&
        best[other].total + match.weight > best[index].total
      ) {
        best[index] = {
          total: best[other].total + match.weight,
          previous: other,
        };
      }
    }
  });
  const chosen: Match[] = [];
  let at = best.reduce(
    (highest, { total }, index) =>
      total > (best[highest]?.total ?? 0) ? index : highest,
    -1,
  );
  while (at >= 0) {
    chosen.unshift(matches[at]);
    at = best[at].previous;
  }
  return chosen;
};

export const MARK_PREFIX = '_Rw';

export const buildSentCopy = ({
  bundle,
  paragraphs,
  id,
  savePointId,
  createdAt,
  fileName,
}: {
  // Prepared with citation anchors.
  bundle: ManuscriptBundle;
  // The exported file, read back.
  paragraphs: readonly ReviewParagraph[];
} & Pick<
  SentCopy,
  'id' | 'savePointId' | 'createdAt' | 'fileName'
>): SentCopy => {
  const { items, sources, hidden } = listExpectedParagraphs(bundle);
  const pairs = new Map(
    pairItems(items, listPrintedItems(paragraphs)).flatMap((match) =>
      match.paragraphs.map((pair) => [pair.printed.index, pair] as const),
    ),
  );
  return {
    version: 1,
    id,
    manuscriptId: bundle.sourceInput.manuscript.id,
    ...(savePointId === undefined ? {} : { savePointId }),
    createdAt,
    fileName,
    sources,
    ...(Object.keys(hidden).length === 0 ? {} : { hidden }),
    valueNames: [...bundle.paperText.values.keys()],
    paragraphs: paragraphs.map((paragraph): SentParagraph => {
      const pair = pairs.get(paragraph.index);
      const { place } = paragraph;
      return {
        mark: `${MARK_PREFIX}${id}_${paragraph.index.toString(36)}`,
        text: textOf(paragraph),
        looks: looksOf(paragraph),
        equations: equationsOf(paragraph),
        ...(place.kind === 'cell'
          ? {
              cell: {
                table: place.table,
                row: place.row,
                column: place.column,
              },
            }
          : {}),
        ...(pair === undefined
          ? {}
          : {
              source: {
                key: pair.expected.key,
                kind: pair.expected.kind,
                start: pair.expected.start,
                end: pair.expected.end,
                spans: pair.spans,
              },
            }),
      };
    }),
  };
};
