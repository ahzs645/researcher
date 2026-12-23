import {
  describeLeftOut,
  hasText,
  splitAtBreaks,
  withDetail,
  type ReviewWorkspace,
} from './changeItem';
import { type ComparedParagraphs } from './paragraphChanges';
import {
  isRunningText,
  newParagraphMarkdown,
  placeNewParagraphs,
} from './paragraphPlacement';
import {
  isAddedPiece,
  isRemovedPiece,
  type ReceivedGroup,
} from './receivedGroups';
import {
  CONTEXT_LENGTH,
  displayText,
  originOf,
  readable,
  type DraftItem,
} from './reviewItemText';
import { type SentParagraph } from './wordReviewTypes';

// A paragraph of the file that is no paragraph of the paper.
export const addedGroupItem = (
  group: ReceivedGroup,
  afterIndex: number,
  workspace: ReviewWorkspace,
): DraftItem | undefined => {
  const kept = group.pieces.filter((piece) => !isRemovedPiece(piece));
  if (!hasText(kept)) return undefined;
  const revision = kept
    .flatMap(({ revisions }) => revisions)
    .find(({ kind }) => kind === 'insert' || kind === 'moveTo');
  const isTracked = kept.every(
    (piece) => isAddedPiece(piece) || piece.text.trim().length === 0,
  );
  const base = {
    ...originOf({ ...revision, isTracked }),
    before: '',
    after: '',
    removed: '',
    added: displayText(kept),
    splices: [],
    removedTokens: [],
  };
  const leftOut = describeLeftOut(kept, workspace.review);
  if (group.paragraphs[0].place.kind === 'cell') {
    return {
      ...base,
      kind: 'UNPLACED',
      ...withDetail(
        'A row or a column was added to a table. Add it in the table itself.',
        leftOut,
      ),
    };
  }
  const markdown = splitAtBreaks(kept)
    .filter(hasText)
    .map(
      (part) =>
        (revision?.move === undefined && isTracked
          ? undefined
          : workspace.movedSources.get(displayText(part).trim())) ??
        newParagraphMarkdown(part[0].paragraph, part, workspace.liveTokens),
    );
  const splice = placeNewParagraphs(
    workspace.sent,
    workspace.sources,
    afterIndex,
    markdown,
  );
  return splice === undefined
    ? {
        ...base,
        kind: 'UNPLACED',
        ...withDetail(
          'It was added where the paper has no running text, such as among the references or on the title page.',
          leftOut,
        ),
      }
    : {
        ...base,
        kind: 'PARAGRAPH_ADDED',
        key: splice.key,
        splices: [splice],
        ...withDetail(leftOut),
      };
};

// The two ends of a move are one change.
export const joinMoves = (
  drafts: DraftItem[],
): Array<{ draft: DraftItem; from: DraftItem }> => {
  const byMove = new Map<string, DraftItem[]>();
  for (const draft of drafts) {
    if (draft.move === undefined) continue;
    byMove.set(draft.move, [...(byMove.get(draft.move) ?? []), draft]);
  }
  const joined = new Map<DraftItem, DraftItem>();
  const gone = new Set<DraftItem>();
  for (const ends of byMove.values()) {
    const from = ends.filter(({ removed }) => removed.length > 0);
    const to = ends.filter(
      ({ removed, added }) => removed.length === 0 && added.length > 0,
    );
    const isWhole =
      from.length > 0 &&
      to.length > 0 &&
      ends.every(({ kind }) => kind !== 'UNPLACED');
    if (!isWhole) continue;
    const [first] = to;
    joined.set(first, {
      ...first,
      kind: 'MOVED',
      removed: from.map(({ removed }) => removed).join('\n'),
      added: to.map(({ added }) => added).join('\n'),
      splices: ends.flatMap(({ splices }) => splices),
      removedTokens: [],
    });
    for (const end of ends) if (end !== first) gone.add(end);
  }
  return drafts
    .filter((draft) => !gone.has(draft))
    .map((draft) => ({ draft: joined.get(draft) ?? draft, from: draft }));
};

// The matches whose sent paragraphs are out of order: moved without tracking.
export const findMovedMatches = (order: number[]): Set<number> => {
  const best: Array<{ length: number; previous: number }> = [];
  order.forEach((value, index) => {
    best[index] = { length: 1, previous: -1 };
    for (let other = 0; other < index; other += 1) {
      if (order[other] < value && best[other].length >= best[index].length) {
        best[index] = { length: best[other].length + 1, previous: other };
      }
    }
  });
  let at = best.reduce(
    (longest, { length }, index) =>
      length > (best[longest]?.length ?? 0) ? index : longest,
    -1,
  );
  const inOrder = new Set<number>();
  while (at >= 0) {
    inOrder.add(at);
    at = best[at].previous;
  }
  return new Set(order.map((_, index) => index).filter((i) => !inOrder.has(i)));
};

export const joinItem = (
  revision: NonNullable<ReceivedGroup['joinsNext']>,
  comparison: ComparedParagraphs,
  own: SentParagraph[],
  next: SentParagraph[],
  nextComparison: ComparedParagraphs | undefined,
  { sources }: ReviewWorkspace,
): DraftItem | undefined => {
  const isEmptied = (paragraphs: ComparedParagraphs | undefined): boolean =>
    paragraphs !== undefined &&
    paragraphs.changes.some(
      ({ start, end, inserted }) =>
        start === 0 && end === paragraphs.text.length && inserted.length === 0,
    );
  // The words of one of them went as well: that is a deleted paragraph.
  if (isEmptied(comparison) || isEmptied(nextComparison)) return undefined;
  const last = own[own.length - 1];
  const [first] = next;
  const base = {
    ...originOf({ ...revision, isTracked: true }),
    before: readable(last.text.slice(-CONTEXT_LENGTH / 2)),
    removed: '\n',
    added: ' ',
    after: readable((first?.text ?? '').slice(0, CONTEXT_LENGTH / 2)),
    removedTokens: [],
  };
  if (
    first === undefined ||
    last.source === undefined ||
    first.source === undefined ||
    last.source.key !== first.source.key ||
    !isRunningText(last) ||
    !isRunningText(first)
  ) {
    return {
      ...base,
      kind: 'UNPLACED',
      splices: [],
      detail:
        'Two parts were joined that the paper keeps apart, so this is for you to do by hand.',
    };
  }
  const { key } = last.source;
  return {
    ...base,
    kind: 'PARAGRAPHS_JOINED',
    key,
    splices: [
      {
        key,
        start: last.source.end,
        end: first.source.spans[0]?.sourceStart ?? first.source.start,
        text: /\s$/.test(sources[key].slice(0, last.source.end)) ? '' : ' ',
      },
    ],
  };
};
