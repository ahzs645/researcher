import { hasOptionMark } from './hiddenText';
import { applySplices } from './sourceSplices';
import { diffIntoHunks, movePosition, type TextHunk } from './textHunks';
import {
  type ReceivedFile,
  type ReviewDecision,
  type ReviewDecisions,
  type ReviewItem,
  type SourceSplice,
} from './wordReviewTypes';

// A paper that changed while the file was away: what was sent, what came back
// and what the paper says now.

export type ReviewConflict = {
  key: string;
  // In the current text.
  start: number;
  end: number;
  original: string;
  mine: string;
  theirs: string;
};

export type ReviewStanding =
  | 'CLEAN'
  // The paper says so already.
  | 'ALREADY'
  // Both sides changed the same words.
  | 'CONFLICT'
  // The section, figure or table is no longer in the paper.
  | 'GONE'
  // There is nothing in the file that could be put into the paper.
  | 'NO_PLACE';

export type PlacedItem = {
  standing: ReviewStanding;
  // In the current text; none for a conflict.
  splices: SourceSplice[];
  conflict?: ReviewConflict;
};

type FieldState = {
  source: string;
  current: string;
  applied: Array<SourceSplice & { order: number }>;
  // From the sent text with the changes taken over so far to the current one.
  hunks: TextHunk[];
  // From the sent text itself.
  hunksOfSent: TextHunk[];
};

export const joinSplices = (
  source: string,
  splices: SourceSplice[],
): SourceSplice | undefined => {
  if (splices.length === 0) return undefined;
  const start = Math.min(...splices.map((splice) => splice.start));
  const end = Math.max(...splices.map((splice) => splice.end));
  return {
    key: splices[0].key,
    start,
    end,
    text: applySplices(
      source.slice(start, end),
      splices.map((splice) => ({
        ...splice,
        start: splice.start - start,
        end: splice.end - start,
      })),
    ),
  };
};

const isOnePlace = ({ splices }: Pick<ReviewItem, 'splices'>): boolean =>
  splices.length > 0 && splices.every(({ key }) => key === splices[0].key);

// The wording an author may change before accepting, or undefined when the
// change is in two places at once.
export const editableText = (
  item: ReviewItem,
  sources: Record<string, string>,
): string | undefined => {
  if (!isOnePlace(item) || item.kind === 'MOVED') return undefined;
  const text = joinSplices(sources[item.splices[0].key], item.splices)?.text;
  // The marks of an optional passage are not wording to type over.
  return text === undefined || hasOptionMark(text) ? undefined : text;
};

const splicesOf = (
  item: ReviewItem,
  decision: ReviewDecision | undefined,
  sources: Record<string, string>,
): SourceSplice[] => {
  if (decision?.text === undefined || !isOnePlace(item)) return item.splices;
  const joined = joinSplices(sources[item.splices[0].key], item.splices);
  return joined === undefined ? [] : [{ ...joined, text: decision.text }];
};

const overlaps = (
  first: { start: number; end: number },
  second: { start: number; end: number },
): boolean => {
  const isPoint = first.start === first.end || second.start === second.end;
  return isPoint
    ? (first.start < second.end && second.start < first.end) ||
        (first.start === first.end &&
          second.start < first.start &&
          first.start < second.end)
    : first.start < second.end && second.start < first.end;
};

const beforeOf = ({ beforeStart, beforeEnd }: TextHunk) => ({
  start: beforeStart,
  end: beforeEnd,
});

const conflictWith = (
  splice: SourceSplice,
  source: string,
  current: string,
  hunks: TextHunk[],
  touched: TextHunk[],
): ReviewConflict => {
  const start = Math.min(
    splice.start,
    ...touched.map(({ beforeStart }) => beforeStart),
  );
  const end = Math.max(
    splice.end,
    ...touched.map(({ beforeEnd }) => beforeEnd),
  );
  const first = touched.find(({ beforeStart }) => beforeStart === start);
  const last = touched.findLast(({ beforeEnd }) => beforeEnd === end);
  const currentStart = first?.afterStart ?? movePosition(hunks, start, 'START');
  const currentEnd = last?.afterEnd ?? movePosition(hunks, end, 'END');
  return {
    key: splice.key,
    start: currentStart,
    end: Math.max(currentStart, currentEnd),
    original: source.slice(start, end),
    mine: current.slice(currentStart, Math.max(currentStart, currentEnd)),
    theirs:
      source.slice(start, splice.start) +
      splice.text +
      source.slice(splice.end, end),
  };
};

// Where a splice of the sent text is once the accepted ones are in it.
const moveThroughApplied = (
  splice: SourceSplice,
  order: number,
  applied: FieldState['applied'],
): SourceSplice => {
  let shiftStart = 0;
  let shiftEnd = 0;
  for (const other of applied) {
    const change = other.text.length - (other.end - other.start);
    const isBefore =
      other.end < splice.start ||
      (other.end === splice.start &&
        (other.start < other.end || other.order <= order));
    if (isBefore) shiftStart += change;
    const isBeforeEnd =
      splice.start === splice.end
        ? isBefore
        : other.end < splice.end ||
          (other.end === splice.end && other.start < other.end) ||
          isBefore;
    if (isBeforeEnd) shiftEnd += change;
  }
  return {
    ...splice,
    start: splice.start + shiftStart,
    end: splice.end + shiftEnd,
  };
};

const placeSplice = (
  splice: SourceSplice,
  order: number,
  { source, current, applied, hunks, hunksOfSent }: FieldState,
):
  | { standing: 'CLEAN' | 'ALREADY'; splice: SourceSplice }
  | { standing: 'CONFLICT'; conflict: ReviewConflict } => {
  const conflictIn = (from: TextHunk[], touched: TextHunk[], text: string) => {
    const conflict = conflictWith(splice, text, current, from, touched);
    return conflict.mine === conflict.theirs
      ? {
          standing: 'ALREADY' as const,
          splice: { ...splice, start: conflict.start, end: conflict.end },
        }
      : { standing: 'CONFLICT' as const, conflict };
  };
  if (applied.some((other) => overlaps(splice, other))) {
    return conflictIn(
      hunksOfSent,
      hunksOfSent.filter((hunk) => overlaps(splice, beforeOf(hunk))),
      source,
    );
  }
  const moved = moveThroughApplied(splice, order, applied);
  const touched = hunks.filter(
    (hunk) =>
      overlaps(moved, beforeOf(hunk)) ||
      // Both sides put something in at the same point.
      (moved.start === moved.end &&
        hunk.beforeStart === hunk.beforeEnd &&
        hunk.beforeStart === moved.start),
  );
  if (touched.length > 0) {
    const base = applySplices(source, applied);
    const conflict = conflictWith(moved, base, current, hunks, touched);
    return conflict.mine === conflict.theirs
      ? {
          standing: 'ALREADY',
          splice: { ...splice, start: conflict.start, end: conflict.end },
        }
      : { standing: 'CONFLICT', conflict };
  }
  const start = movePosition(hunks, moved.start, 'START');
  return {
    standing: 'CLEAN',
    splice: {
      ...splice,
      start,
      end:
        moved.start === moved.end
          ? start
          : movePosition(hunks, moved.end, 'END'),
    },
  };
};

export const placeReviewItems = (
  { items, sources }: Pick<ReceivedFile, 'items' | 'sources'>,
  decisions: ReviewDecisions,
  // The texts of the paper now; a missing one has been deleted.
  current: Record<string, string | undefined>,
): Map<string, PlacedItem> => {
  const orderOf = new Map(items.map(({ id }, index) => [id, index]));
  const appliedByKey = new Map<string, FieldState['applied']>();
  for (const item of items) {
    if (decisions[item.id]?.state !== 'APPLIED') continue;
    // A resolved conflict is not a change of the sent text.
    if (decisions[item.id].mine !== undefined) continue;
    for (const splice of splicesOf(item, decisions[item.id], sources)) {
      appliedByKey.set(splice.key, [
        ...(appliedByKey.get(splice.key) ?? []),
        { ...splice, order: orderOf.get(item.id) ?? 0 },
      ]);
    }
  }
  const states = new Map<string, FieldState | undefined>();
  const stateOf = (key: string): FieldState | undefined => {
    if (states.has(key)) return states.get(key);
    const now = current[key];
    const source = sources[key] ?? '';
    const applied = appliedByKey.get(key) ?? [];
    const state =
      now === undefined
        ? undefined
        : {
            source,
            current: now,
            applied,
            hunks: diffIntoHunks(applySplices(source, applied), now),
            hunksOfSent: diffIntoHunks(source, now),
          };
    states.set(key, state);
    return state;
  };

  return new Map(
    items.map((item): [string, PlacedItem] => {
      if (item.splices.length === 0) {
        return [item.id, { standing: 'NO_PLACE', splices: [] }];
      }
      const decision = decisions[item.id];
      const order = orderOf.get(item.id) ?? 0;
      const own =
        decision?.mine === undefined
          ? splicesOf(item, decision, sources)
          : item.splices;
      const placed: SourceSplice[] = [];
      let areAllThere = true;
      const hasConflict = (splices: SourceSplice[]) =>
        splices.some((splice) => {
          const state = stateOf(splice.key);
          return (
            state !== undefined &&
            placeSplice(splice, order, state).standing === 'CONFLICT'
          );
        });
      if (own.some(({ key }) => stateOf(key) === undefined)) {
        return [item.id, { standing: 'GONE', splices: [] }];
      }
      if (hasConflict(own)) {
        const joined = isOnePlace(item)
          ? joinSplices(sources[own[0].key], own)
          : undefined;
        const state = joined === undefined ? undefined : stateOf(joined.key);
        const result =
          joined === undefined || state === undefined
            ? undefined
            : placeSplice(joined, order, state);
        if (result?.standing === 'ALREADY') {
          return [item.id, { standing: 'ALREADY', splices: [] }];
        }
        return [
          item.id,
          {
            standing: 'CONFLICT',
            splices: [],
            ...(result?.standing === 'CONFLICT'
              ? { conflict: result.conflict }
              : {}),
          },
        ];
      }
      for (const splice of own) {
        const state = stateOf(splice.key) as FieldState;
        const result = placeSplice(splice, order, state);
        if (result.standing === 'CONFLICT') continue;
        if (result.standing === 'ALREADY') continue;
        areAllThere = false;
        placed.push(result.splice);
      }
      return [
        item.id,
        areAllThere
          ? { standing: 'ALREADY', splices: [] }
          : { standing: 'CLEAN', splices: placed },
      ];
    }),
  );
};

export type ReviewPlan = {
  // The new text of every field that changes.
  texts: Record<string, string>;
  splices: SourceSplice[];
  applied: string[];
  // Accepted, but the words they change have changed since.
  waiting: string[];
};

// What accepting comes to, as one new text for each field.
export const planReview = (
  file: Pick<ReceivedFile, 'items' | 'sources'>,
  decisions: ReviewDecisions,
  current: Record<string, string | undefined>,
): ReviewPlan => {
  const placed = placeReviewItems(file, decisions, current);
  const taken = new Map<string, SourceSplice[]>();
  const applied: string[] = [];
  const waiting: string[] = [];
  for (const item of file.items) {
    const decision = decisions[item.id];
    if (decision?.state !== 'ACCEPTED' || item.kind === 'COMMENT') continue;
    const place = placed.get(item.id);
    let splices = place?.splices ?? [];
    if (place?.standing === 'ALREADY') {
      applied.push(item.id);
      continue;
    }
    if (place?.standing === 'CONFLICT') {
      const { conflict } = place;
      if (
        conflict === undefined ||
        decision.text === undefined ||
        decision.mine !== conflict.mine
      ) {
        waiting.push(item.id);
        continue;
      }
      splices = [
        {
          key: conflict.key,
          start: conflict.start,
          end: conflict.end,
          text: decision.text,
        },
      ];
    } else if (place?.standing !== 'CLEAN') {
      waiting.push(item.id);
      continue;
    } else if (decision.mine !== undefined) {
      // The words it was decided against are gone: decide again.
      waiting.push(item.id);
      continue;
    }
    const collides = splices.some((splice) =>
      (taken.get(splice.key) ?? []).some((other) => overlaps(splice, other)),
    );
    if (collides) {
      waiting.push(item.id);
      continue;
    }
    for (const splice of splices) {
      taken.set(splice.key, [...(taken.get(splice.key) ?? []), splice]);
    }
    applied.push(item.id);
  }
  const texts: Record<string, string> = {};
  for (const [key, splices] of taken) {
    const text = applySplices(current[key] ?? '', splices);
    if (text !== current[key]) texts[key] = text;
  }
  return { texts, splices: [...taken.values()].flat(), applied, waiting };
};
