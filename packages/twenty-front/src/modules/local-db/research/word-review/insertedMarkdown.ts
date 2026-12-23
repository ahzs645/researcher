import { ommlToLatex } from '@/local-db/research/manuscript/manuscriptOmml';
import {
  wordInlineMarkdown,
  type WordInlineMode,
  type WordInlinePiece,
} from '@/local-db/research/manuscript/manuscriptWordInline';

import { type StreamPiece } from './receivedGroups';
import { type SourceBlockKind } from './wordReviewTypes';

export type TextLook = {
  bold: boolean;
  italic: boolean;
  script?: 'superscript' | 'subscript';
};

export const PLAIN_LOOK: TextLook = { bold: false, italic: false };

// How a live part was printed and what stands for it in the source.
export type LiveToken = {
  mark: string;
  printed: string;
  token: string;
  kind: string;
};

const modeOf = (kind: SourceBlockKind): WordInlineMode =>
  kind === 'CAPTION' || kind === 'CELL'
    ? 'caption'
    : kind === 'SECTION_HEADING' || kind === 'TITLE'
      ? 'heading'
      : 'markdown';

// A printed citation typed or copied somewhere else is the same citation. A
// bare number is not enough to know it by.
const isTellingLabel = ({ kind, printed }: LiveToken): boolean =>
  (kind === 'CITATION' || kind === 'CROSS_REFERENCE') &&
  /\p{L}{3,}/u.test(printed) &&
  /\d/.test(printed);

type Part = WordInlinePiece | { kind: 'token'; token: string };

const splitAtLabels = (
  { text, piece, paragraph, offset }: StreamPiece,
  liveTokens: LiveToken[],
): Array<{ text: string } | { token: string }> => {
  const byMark = new Map(liveTokens.map((live) => [live.mark, live]));
  const found: Array<{ start: number; end: number; token: string }> = [];
  for (const { name, start, end } of paragraph.marks) {
    const live = byMark.get(name);
    if (live === undefined || end === undefined || end <= start) continue;
    const from = start - offset;
    if (text.slice(from, end - offset) === live.printed && from >= 0) {
      found.push({ start: from, end: end - offset, token: live.token });
    }
  }
  if (piece?.kind === 'text') {
    for (const live of liveTokens.filter(isTellingLabel)) {
      let start = text.indexOf(live.printed);
      while (start >= 0) {
        const end = start + live.printed.length;
        if (
          !found.some((other) => start < other.end && other.start < end) &&
          !/[\p{L}\p{N}]/u.test(`${text[start - 1] ?? ''}${text[end] ?? ''}`)
        ) {
          found.push({ start, end, token: live.token });
        }
        start = text.indexOf(live.printed, end);
      }
    }
  }
  const parts: Array<{ text: string } | { token: string }> = [];
  let cursor = 0;
  for (const { start, end, token } of found.sort(
    (first, second) => first.start - second.start,
  )) {
    if (start < cursor) continue;
    if (start > cursor) parts.push({ text: text.slice(cursor, start) });
    parts.push({ token });
    cursor = end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
};

// What a co-author typed, as the text the paper stores. `surroundings` is the
// look of the text it goes into: bold words added inside bold words need no
// marks of their own.
export const insertedMarkdown = (
  pieces: StreamPiece[],
  kind: SourceBlockKind,
  surroundings: TextLook,
  liveTokens: LiveToken[],
): string => {
  const parts = pieces.flatMap((streamPiece): Part[] => {
    const { piece } = streamPiece;
    if (piece === undefined) return [];
    return splitAtLabels(streamPiece, liveTokens).flatMap((part): Part[] => {
      if ('token' in part) return [{ kind: 'token', token: part.token }];
      if (piece.kind === 'math') {
        const latex = ommlToLatex(piece.math ?? '');
        return latex.length === 0
          ? []
          : [{ kind: 'math', latex, isDisplay: false }];
      }
      // Pictures, objects and notes have no text to put into the paper.
      if (piece.kind !== 'text') return [];
      const { format, link } = piece;
      return [
        {
          kind: 'text',
          text: part.text,
          bold: format.bold && !surroundings.bold,
          italic: format.italic && !surroundings.italic,
          ...(format.script === undefined ||
          format.script === surroundings.script
            ? {}
            : {
                script:
                  format.script === 'superscript'
                    ? ('SUPERSCRIPT' as const)
                    : ('SUBSCRIPT' as const),
              }),
          ...(link !== undefined && /^(?:https?:|mailto:)/i.test(link)
            ? { href: link }
            : {}),
        },
      ];
    });
  });

  let output = '';
  let run: WordInlinePiece[] = [];
  const flush = () => {
    if (run.length > 0) output += wordInlineMarkdown(run, modeOf(kind));
    run = [];
  };
  for (const part of parts) {
    if (part.kind === 'token') {
      flush();
      output += part.token;
    } else run.push(part);
  }
  flush();
  return kind === 'CELL'
    ? output.replace(/\s*\n\s*/g, ' ').replace(/(?<!\\)\|/g, '\\|')
    : output;
};
