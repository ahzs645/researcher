import { diffSequences } from '@/local-db/research/history/researchHistorySequenceDiff';
import { type ReviewParagraph, type Revision } from 'document-kit/word-review';

import { type TextLook } from './insertedMarkdown';
import {
  BREAK,
  isAddedPiece,
  isRemovedPiece,
  type ReceivedGroup,
  type StreamPiece,
} from './receivedGroups';
import { equationLetters } from './sentCopy';
import { joinChangesOfNumbers } from './wholeNumberChanges';
import { type SentParagraph } from './wordReviewTypes';

// One change against the text that was sent, tracked or not.
export type ParagraphChange = {
  // In the sent paragraphs, joined by breaks.
  start: number;
  end: number;
  inserted: StreamPiece[];
  isTracked: boolean;
  author?: string;
  date?: string;
  move?: string;
};

export type LookChange = {
  start: number;
  end: number;
  before: TextLook;
  after: TextLook;
  // What changed, in Word's terms; empty when only the sent copy tells.
  changed: readonly string[];
  isTracked: boolean;
  author?: string;
  date?: string;
};

export type EquationChange = {
  at: number;
  piece: StreamPiece;
  isTracked: boolean;
  author?: string;
  date?: string;
};

export type ComparedParagraphs = {
  text: string;
  starts: number[];
  changes: ParagraphChange[];
  looks: LookChange[];
  equations: EquationChange[];
  // For each paragraph of the file, where its characters are in `text`.
  positions: Map<ReviewParagraph, number[]>;
};

// A number is one word, sign and decimals included.
const WORD =
  /\u2029|(?:(?<![\p{L}\p{N}_])[−-])?\d+(?:[.,]\d+)*[\p{L}\p{N}_]*|[\p{L}\p{N}_]+|[^\S\u2029]+|[^\s]/gu;

const comparable = (word: string): string =>
  // Word processors swap kinds of space without anyone asking.
  word === BREAK || word.trim().length > 0 ? word : ' ';

const splitWords = (text: string): string[] => text.match(WORD) ?? [];

// For each character of `received`, its place in `sent`, or -1.
const mapCharacters = (sent: string, received: string): Int32Array => {
  const places = new Int32Array(received.length).fill(-1);
  let sentAt = 0;
  let receivedAt = 0;
  const sentWords = splitWords(sent);
  let sentWord = 0;
  const runs = diffSequences(sentWords, splitWords(received), comparable);
  runs.forEach(({ kind, items }, runIndex) => {
    // A space between two changed words belongs to the change: one phrase was
    // put in place of another, not one word at a time.
    const isInsideChange =
      kind === 'SAME' &&
      runIndex > 0 &&
      runIndex < runs.length - 1 &&
      items.every((word) => word !== BREAK && word.trim().length === 0);
    for (const word of items) {
      if (kind === 'SAME' && !isInsideChange) {
        const original = sentWords[sentWord];
        for (let index = 0; index < word.length; index += 1) {
          places[receivedAt + index] =
            sentAt + Math.min(index, original.length - 1);
        }
      }
      if (kind !== 'ADDED') {
        sentAt += sentWords[sentWord].length;
        sentWord += 1;
      }
      if (kind !== 'REMOVED') receivedAt += word.length;
    }
  });
  return places;
};

export const lookInParagraphs = (
  sent: SentParagraph[],
  starts: number[],
  position: number,
): TextLook => {
  for (let index = sent.length - 1; index >= 0; index -= 1) {
    if (position < starts[index]) continue;
    const local = position - starts[index];
    const look = sent[index].looks.find(
      ({ start, end }) => start <= local && local < end,
    );
    return look === undefined
      ? { bold: false, italic: false }
      : {
          bold: look.bold,
          italic: look.italic,
          ...(look.script === undefined ? {} : { script: look.script }),
        };
  }
  return { bold: false, italic: false };
};

const isSameLook = (first: TextLook, second: TextLook): boolean =>
  first.bold === second.bold &&
  first.italic === second.italic &&
  first.script === second.script;

const originOf = (
  revision: Revision | undefined,
): Pick<ParagraphChange, 'isTracked' | 'author' | 'date' | 'move'> =>
  revision === undefined
    ? { isTracked: false }
    : {
        isTracked: true,
        ...(revision.author === undefined ? {} : { author: revision.author }),
        ...(revision.date === undefined ? {} : { date: revision.date }),
        ...(revision.move === undefined ? {} : { move: revision.move }),
      };

export const compareParagraphs = (
  sent: SentParagraph[],
  groups: ReceivedGroup[],
): ComparedParagraphs => {
  const text = sent.map((paragraph) => paragraph.text).join(BREAK);
  const starts: number[] = [];
  let length = 0;
  for (const paragraph of sent) {
    starts.push(length);
    length += paragraph.text.length + BREAK.length;
  }
  const places = mapCharacters(
    text,
    groups.map(({ original }) => original).join(BREAK),
  );
  const equationAt = new Map(
    sent.flatMap(({ equations }, index) =>
      equations.map((equation) => [starts[index] + equation.at, equation.text]),
    ),
  );

  const changes: ParagraphChange[] = [];
  const looks: LookChange[] = [];
  const equations: EquationChange[] = [];
  const positions: ComparedParagraphs['positions'] = new Map();
  let isOpen = false;
  let next = 0;
  let receivedAt = 0;

  const change = (origin: ReturnType<typeof originOf>): ParagraphChange => {
    const last = changes[changes.length - 1];
    if (
      isOpen &&
      last !== undefined &&
      last.isTracked === origin.isTracked &&
      last.author === origin.author &&
      last.move === origin.move
    ) {
      return last;
    }
    const added = { start: next, end: next, inserted: [], ...origin };
    changes.push(added);
    isOpen = true;
    return added;
  };
  const remove = (end: number, origin: ReturnType<typeof originOf>) => {
    if (end <= next) return;
    change(origin).end = end;
    next = end;
  };
  const insert = (
    piece: StreamPiece,
    from: number,
    to: number,
    origin: ReturnType<typeof originOf>,
  ) => {
    const { inserted } = change(origin);
    const last = inserted[inserted.length - 1];
    if (
      last !== undefined &&
      last.piece === piece.piece &&
      last.paragraph === piece.paragraph &&
      last.offset + last.text.length === piece.offset + from
    ) {
      last.text += piece.text.slice(from, to);
      return;
    }
    inserted.push({
      ...piece,
      text: piece.text.slice(from, to),
      offset: piece.offset + from,
    });
  };
  const noteLook = (piece: StreamPiece, at: number) => {
    const format = piece.piece?.format;
    if (format === undefined || piece.piece?.kind !== 'text') return;
    const revision = piece.piece.formatRevision;
    const sentLook = lookInParagraphs(sent, starts, at);
    const before = revision?.before ?? format;
    const isUntracked = !isSameLook(before, sentLook);
    if (revision === undefined && !isUntracked) return;
    const last = looks[looks.length - 1];
    const added: LookChange = {
      start: at,
      end: at + 1,
      before: sentLook,
      after: format,
      changed: revision?.changed ?? [],
      isTracked: revision !== undefined,
      ...(revision?.author === undefined ? {} : { author: revision.author }),
      ...(revision?.date === undefined ? {} : { date: revision.date }),
    };
    if (
      last !== undefined &&
      last.end === at &&
      last.isTracked === added.isTracked &&
      last.author === added.author &&
      isSameLook(last.before, added.before) &&
      isSameLook(last.after, added.after) &&
      last.changed.join() === added.changed.join()
    ) {
      last.end = at + 1;
      return;
    }
    looks.push(added);
  };
  const noteEquation = (piece: StreamPiece, at: number) => {
    const { piece: source } = piece;
    if (source?.kind !== 'math') return;
    const revision = source.mathRevisions?.[0];
    const sentText = equationAt.get(at);
    const before = equationLetters(source.mathBefore ?? source.math ?? '');
    const isUntracked = sentText !== undefined && sentText !== before;
    if (revision === undefined && !isUntracked) return;
    equations.push({
      at,
      piece,
      isTracked: revision !== undefined,
      ...(revision?.author === undefined ? {} : { author: revision.author }),
      ...(revision?.date === undefined ? {} : { date: revision.date }),
    });
  };
  const note = (piece: StreamPiece, index: number) => {
    let own = positions.get(piece.paragraph);
    if (own === undefined) {
      own = [];
      positions.set(piece.paragraph, own);
    }
    own[piece.offset + index] = next;
  };

  const readCharacter = (piece: StreamPiece, index: number) => {
    const place = places[receivedAt];
    receivedAt += 1;
    const removal = piece.revisions.find(
      ({ kind }) => kind === 'delete' || kind === 'moveFrom',
    );
    if (place < next) {
      note(piece, index);
      if (place < 0 && removal === undefined) {
        insert(piece, index, index + 1, originOf(undefined));
      }
      return;
    }
    remove(place, originOf(undefined));
    note(piece, index);
    if (removal !== undefined) {
      remove(place + 1, originOf(removal));
      return;
    }
    isOpen = false;
    noteLook(piece, place);
    noteEquation(piece, place);
    next = place + 1;
  };

  groups.forEach((group, groupIndex) => {
    if (groupIndex > 0) {
      const paragraph = group.paragraphs[0];
      readCharacter(
        {
          text: BREAK,
          isBreak: true,
          revisions: [],
          paragraph,
          offset: 0,
        },
        0,
      );
    }
    for (const piece of group.pieces) {
      if (isAddedPiece(piece)) {
        for (let index = 0; index < piece.text.length; index += 1) {
          note(piece, index);
        }
        if (isRemovedPiece(piece)) continue;
        const revision = piece.revisions.find(
          ({ kind }) => kind === 'insert' || kind === 'moveTo',
        );
        insert(piece, 0, piece.text.length, originOf(revision));
        continue;
      }
      for (let index = 0; index < piece.text.length; index += 1) {
        readCharacter(piece, index);
      }
    }
    // The end of the last paragraph, for a comment that reaches it. A break
    // before it was noted as a piece of its own.
    const last = group.paragraphs[group.paragraphs.length - 1];
    const own = positions.get(last) ?? [];
    own[last.pieces.reduce((sum, piece) => sum + piece.text.length, 0)] = next;
    positions.set(last, own);
  });
  remove(text.length, originOf(undefined));

  const isNoise = ({ start, end, inserted, isTracked }: ParagraphChange) =>
    !isTracked &&
    text.slice(start, end).trim().length === 0 &&
    !text.slice(start, end).includes(BREAK) &&
    inserted.every((piece) => !piece.isBreak && piece.text.trim().length === 0);
  const paragraphAt = (position: number) =>
    [...positions].find(([, own]) => own.includes(position))?.[0];
  return {
    text,
    starts,
    changes: joinChangesOfNumbers(
      changes.filter((candidate) => !isNoise(candidate)),
      text,
      sent,
      starts,
      paragraphAt,
    ),
    looks,
    equations,
    positions,
  };
};
