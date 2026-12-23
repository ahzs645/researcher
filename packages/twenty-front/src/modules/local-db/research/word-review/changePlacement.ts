import { diffWords } from '@/local-db/research/history/researchHistoryTextDiff';

import {
  insertedMarkdown,
  type LiveToken,
  type TextLook,
} from './insertedMarkdown';
import { insertionPlace, removedRange } from './sourcePlacement';
import { type StreamPiece } from './receivedGroups';
import { describeValueEdit, findValueNames } from './valueTokens';
import {
  type PrintedSpan,
  type ReviewCaution,
  type SentParagraph,
  type SourceSplice,
} from './wordReviewTypes';

// Where a change inside one printed paragraph lands in the source, and what
// stands in its way.
export type PlacedChange = {
  splices: SourceSplice[];
  caution?: ReviewCaution;
  removedTokens: string[];
  detail?: string;
  // Why there is no place for it.
  problem?: string;
};

type LocalChange = { start: number; end: number; inserted: StreamPiece[] };

const isLive = ({ kind }: PrintedSpan): boolean =>
  kind !== 'TEXT' && kind !== 'LABEL';

const textOfPieces = (pieces: StreamPiece[]): string =>
  pieces.map(({ text }) => text).join('');

const slicePieces = (
  pieces: StreamPiece[],
  start: number,
  end: number,
): StreamPiece[] => {
  let at = 0;
  return pieces.flatMap((piece) => {
    const from = Math.max(0, start - at);
    const to = Math.min(piece.text.length, end - at);
    at += piece.text.length;
    return to <= from
      ? []
      : [
          {
            ...piece,
            text: piece.text.slice(from, to),
            offset: piece.offset + from,
          },
        ];
  });
};

// A sentence typed again around a citation: only what really differs changes,
// so the citation inside it stays what it was.
const refine = (text: string, change: LocalChange): LocalChange[] => {
  const typed = textOfPieces(change.inserted);
  const parts = diffWords(text.slice(change.start, change.end), typed);
  const changes: LocalChange[] = [];
  let at = change.start;
  let typedAt = 0;
  let open: LocalChange | undefined;
  for (const { kind, text: part } of parts) {
    if (kind === 'SAME') {
      open = undefined;
      at += part.length;
      typedAt += part.length;
      continue;
    }
    if (open === undefined) {
      open = { start: at, end: at, inserted: [] };
      changes.push(open);
    }
    if (kind === 'REMOVED') {
      at += part.length;
      open.end = at;
    } else {
      open.inserted.push(
        ...slicePieces(change.inserted, typedAt, typedAt + part.length),
      );
      typedAt += part.length;
    }
  }
  return changes;
};

// A live part as it would read after all of these changes. Several can fall in
// one number: 4.90 made 5.10 is a new first digit and a new middle one.
const wordingAfter = (
  text: string,
  { printedStart, printedEnd }: PrintedSpan,
  changes: LocalChange[],
): string => {
  let at = printedStart;
  let wording = '';
  for (const { start, end, inserted } of changes) {
    if (end < printedStart || start > printedEnd) continue;
    wording += text.slice(at, Math.max(at, start)) + textOfPieces(inserted);
    at = Math.max(at, Math.min(end, printedEnd));
  }
  return wording + text.slice(at, printedEnd);
};

const cautionFor = (
  kind: NonNullable<SentParagraph['source']>['kind'],
): ReviewCaution | undefined =>
  kind === 'CAPTION'
    ? { kind: 'CAPTION' }
    : kind === 'CELL'
      ? { kind: 'CELL' }
      : undefined;

export const placeChange = (
  sent: SentParagraph,
  sources: Record<string, string>,
  change: LocalChange,
  liveTokens: LiveToken[],
  lookAt: (position: number) => TextLook,
): PlacedChange => {
  const { source: place, text } = sent;
  if (place === undefined) {
    return { splices: [], removedTokens: [], problem: 'NOT_SOURCED' };
  }
  const source = sources[place.key];
  const { spans, key, kind } = place;
  const typed = textOfPieces(change.inserted);
  const touches = (span: PrintedSpan): boolean =>
    change.start < span.printedEnd && span.printedStart < change.end;
  const covers = (span: PrintedSpan): boolean =>
    change.start <= span.printedStart && span.printedEnd <= change.end;
  const splits = (span: PrintedSpan): boolean =>
    span.printedStart < change.start &&
    change.start < span.printedEnd &&
    change.start === change.end;

  const labels = spans.filter((span) => span.kind === 'LABEL');
  const touchedLabel = labels.find(
    (span) =>
      touches(span) ||
      splits(span) ||
      // At the very front, before "Figure 2.".
      (span.printedStart === 0 && change.end === 0),
  );
  if (touchedLabel !== undefined && change.start < touchedLabel.printedEnd) {
    if (change.end <= touchedLabel.printedEnd) {
      return { splices: [], removedTokens: [], problem: 'LABEL' };
    }
    return placeChange(
      sent,
      sources,
      { ...change, start: touchedLabel.printedEnd },
      liveTokens,
      lookAt,
    );
  }
  if (touchedLabel !== undefined && change.end > touchedLabel.printedStart) {
    if (change.start >= touchedLabel.printedStart) {
      return { splices: [], removedTokens: [], problem: 'LABEL' };
    }
    return placeChange(
      sent,
      sources,
      { ...change, end: touchedLabel.printedStart },
      liveTokens,
      lookAt,
    );
  }

  const live = spans.filter(isLive);
  const broken = live.find(
    (span) => splits(span) || (touches(span) && !covers(span)),
  );
  const covered = live.filter((span) => touches(span) && covers(span));

  // The live part as it stands, for the author to change by hand.
  const askAbout = (
    span: PrintedSpan,
    changes: LocalChange[] = [change],
  ): PlacedChange => {
    const token = source.slice(span.sourceStart, span.sourceEnd);
    const valueName =
      span.kind === 'VALUE' ? findValueNames(token)[0]?.name : undefined;
    const printed = text.slice(span.printedStart, span.printedEnd);
    const proposed = wordingAfter(text, span, changes);
    const range = removedRange(
      source,
      spans,
      place,
      Math.min(change.start, span.printedStart),
      Math.max(change.end, span.printedEnd),
      true,
    );
    return {
      splices:
        span.kind === 'VALUE' || range === undefined
          ? []
          : [
              {
                key,
                start: range.start,
                end: range.end,
                text: source.slice(range.start, range.end),
              },
            ],
      caution: {
        kind: span.kind as Extract<ReviewCaution, { token: string }>['kind'],
        token,
        ...(valueName === undefined ? {} : { valueName }),
      },
      removedTokens: [],
      ...(valueName === undefined
        ? {}
        : {
            detail: describeValueEdit({ name: valueName, printed, proposed }),
          }),
    };
  };

  if (broken !== undefined) return askAbout(broken);

  if (covered.length > 0 && typed.trim().length > 0) {
    const finer = refine(text, change);
    const isFiner =
      finer.length !== 1 ||
      finer[0].start !== change.start ||
      finer[0].end !== change.end;
    if (!isFiner) return askAbout(covered[0]);
    const placed = finer.map((part) =>
      placeChange(sent, sources, part, liveTokens, lookAt),
    );
    const asking = placed.find(
      ({ caution }) => caution !== undefined && 'token' in caution,
    );
    // Half of a sentence cannot be taken over while the rest waits.
    if (asking?.detail !== undefined) {
      const value = covered.find(
        ({ kind: spanKind, printedStart, printedEnd }) =>
          spanKind === 'VALUE' &&
          finer.some(
            ({ start, end }) => start < printedEnd && printedStart < end,
          ),
      );
      if (value !== undefined) {
        return { ...asking, detail: askAbout(value, finer).detail };
      }
    }
    if (asking !== undefined) return asking;
    const caution = placed.find((part) => part.caution !== undefined)?.caution;
    return {
      splices: placed.flatMap(({ splices }) => splices),
      removedTokens: placed.flatMap(({ removedTokens }) => removedTokens),
      ...(caution === undefined ? {} : { caution }),
    };
  }
  // A number that comes from elsewhere is reported even when it is deleted
  // alone; inside a deleted sentence it goes with the sentence.
  const onlyValue =
    covered.length === 1 &&
    covered[0].kind === 'VALUE' &&
    text.slice(change.start, change.end).trim() ===
      text.slice(covered[0].printedStart, covered[0].printedEnd).trim();
  if (onlyValue) return askAbout(covered[0]);
  if (kind === 'CODE') {
    return {
      splices: [],
      caution: { kind: 'CODE', token: source.slice(place.start, place.end) },
      removedTokens: [],
    };
  }

  const caution = cautionFor(kind);
  const look = change.inserted.find(
    ({ piece, text: own }) => piece?.kind === 'text' && own.trim().length > 0,
  )?.piece?.format;
  const result = (start: number, end: number, replacement: string) => ({
    splices: [{ key, start, end, text: replacement }],
    removedTokens: covered.map((span) =>
      source.slice(span.sourceStart, span.sourceEnd),
    ),
    ...(caution === undefined ? {} : { caution }),
  });
  if (change.end > change.start) {
    const range = removedRange(
      source,
      spans,
      place,
      change.start,
      change.end,
      typed.length > 0,
    );
    if (range === undefined) {
      return { splices: [], removedTokens: [], problem: 'NOT_FOUND' };
    }
    const typedText =
      typed.length === 0
        ? ''
        : insertedMarkdown(
            change.inserted,
            kind,
            lookAt(change.start),
            liveTokens,
          );
    return result(
      range.start,
      range.end,
      `${range.closers}${typedText}${range.openers}`,
    );
  }
  const { at, surroundings } = insertionPlace(
    spans,
    place,
    change.start,
    look,
    lookAt,
  );
  return result(
    at,
    at,
    insertedMarkdown(change.inserted, kind, surroundings, liveTokens),
  );
};
