import { type WordReview } from 'document-kit/word-review';

import {
  changeItem,
  describeUnsourced,
  type ReviewWorkspace,
} from './changeItem';
import { hideText, keepHiddenText } from './hiddenText';
import { type LiveToken } from './insertedMarkdown';
import { compareParagraphs, type ComparedParagraphs } from './paragraphChanges';
import { describeLostEquations, restoreLostEquations } from './lostEquations';
import {
  addedGroupItem,
  findMovedMatches,
  joinItem,
  joinMoves,
} from './paragraphItems';
import {
  newParagraphMarkdown,
  placeNewParagraphs,
  removeParagraph,
} from './paragraphPlacement';
import { groupReceivedParagraphs, isRemovedPiece } from './receivedGroups';
import { matchParagraphs } from './receivedMatching';
import {
  commentItems,
  equationItem,
  lookItem,
  lossItems,
} from './reviewItemDetails';
import { displayText, readable, type DraftItem } from './reviewItemText';
import {
  type ReviewItem,
  type SentCopy,
  type SentParagraph,
} from './wordReviewTypes';

const listLiveTokens = ({ paragraphs, sources }: SentCopy): LiveToken[] =>
  paragraphs.flatMap(({ mark, text, source }) =>
    source === undefined
      ? []
      : source.spans.flatMap((span, index) =>
          span.kind === 'TEXT' || span.kind === 'LABEL'
            ? []
            : [
                {
                  mark: `${mark}_${index.toString(36)}`,
                  printed: text.slice(span.printedStart, span.printedEnd),
                  token: sources[source.key].slice(
                    span.sourceStart,
                    span.sourceEnd,
                  ),
                  kind: span.kind,
                },
              ],
        ),
  );

const isOnlyEquations = ({
  kind,
  isTracked,
  removed,
  added,
}: DraftItem): boolean =>
  (kind === 'DELETED' || kind === 'PARAGRAPH_DELETED') &&
  !isTracked &&
  added.length === 0 &&
  removed.replaceAll('[equation]', '').trim().length === 0;

export const buildReviewItems = (
  received: WordReview,
  sentCopy: SentCopy,
): ReviewItem[] => {
  const { review, lostCount } = restoreLostEquations(received, sentCopy);
  const { paragraphs: sent, hidden, valueNames = [] } = sentCopy;
  // Nothing below may take text for changed that the file never held.
  const sources = Object.fromEntries(
    Object.entries(sentCopy.sources).map(([key, text]) => [
      key,
      hideText(text, hidden?.[key]),
    ]),
  );
  const groups = groupReceivedParagraphs(review.paragraphs);
  const matches = matchParagraphs(groups, sent);
  const movedSources = new Map<string, string>();
  const workspace: ReviewWorkspace = {
    sent,
    sources,
    review,
    liveTokens: listLiveTokens(sentCopy),
    movedSources,
  };
  const compared = matches.map(({ sent: own, groups: received }) =>
    own.length === 0 || received.length === 0
      ? undefined
      : compareParagraphs(
          own.map((index) => sent[index]),
          received.map((index) => groups[index]),
        ),
  );
  // First what was taken away by a move, so its text can be put back whole.
  matches.forEach(({ sent: own }, index) => {
    for (const change of compared[index]?.changes ?? []) {
      if (change.move === undefined || change.end === change.start) continue;
      const draft = changeItem(
        change,
        compared[index] as ComparedParagraphs,
        own.map((sentIndex) => sent[sentIndex]),
        workspace,
      );
      for (const splice of draft?.splices ?? []) {
        movedSources.set(
          (draft?.removed ?? '').trim(),
          sources[splice.key].slice(splice.start, splice.end).trim(),
        );
      }
    }
  });

  const placedMatches = matches
    .map((match, index) => ({ match, index }))
    .filter(
      ({ match }) => match.sent.length === 1 && match.groups.length === 1,
    );
  const movedAmongPlaced = findMovedMatches(
    placedMatches.map(({ match }) => match.sent[0]),
  );
  const moved = new Set(
    [...movedAmongPlaced].map((index) => placedMatches[index].index),
  );

  const drafts: DraftItem[] = [];
  const order: number[] = [];
  const push = (draft: DraftItem | undefined, position: number) => {
    if (draft === undefined) return;
    drafts.push(draft);
    order.push(position);
  };
  const placeOf = new Map<
    WordReview['paragraphs'][number],
    { compared: ComparedParagraphs; own: SentParagraph[]; position: number }
  >();
  let lastSent = -1;
  let missing: SentParagraph[] = [];
  const flushMissing = (position: number) => {
    if (missing.length === 0) return;
    push(
      {
        kind: 'UNPLACED',
        isTracked: false,
        before: '',
        removed: missing.map(({ text }) => readable(text)).join('\n'),
        added: '',
        after: '',
        splices: [],
        removedTokens: [],
        detail: describeUnsourced(sent, missing[0]),
      },
      position,
    );
    missing = [];
  };

  matches.forEach((match, position) => {
    const own = match.sent.map((index) => sent[index]);
    if (match.groups.length === 0) {
      const [paragraph] = own;
      if (paragraph.text.trim().length > 0) {
        const splice = removeParagraph(paragraph, sources);
        if (splice === undefined) missing.push(paragraph);
        else {
          flushMissing(position);
          push(
            {
              kind: 'PARAGRAPH_DELETED',
              isTracked: false,
              key: splice.key,
              before: '',
              removed: readable(paragraph.text),
              added: '',
              after: '',
              splices: [splice],
              removedTokens: [],
            },
            position,
          );
        }
      }
      lastSent = Math.max(lastSent, match.sent[0]);
      return;
    }
    flushMissing(position);
    const received = match.groups.map((index) => groups[index]);
    if (own.length === 0) {
      for (const group of received) {
        push(addedGroupItem(group, lastSent, workspace), position);
      }
      return;
    }
    const comparison = compared[position] as ComparedParagraphs;
    for (const group of received) {
      for (const paragraph of group.paragraphs) {
        placeOf.set(paragraph, { compared: comparison, own, position });
      }
    }
    if (moved.has(position)) {
      const removal = removeParagraph(own[0], sources);
      const { source, text } = own[0];
      if (removal !== undefined && source !== undefined) {
        const isSame = comparison.changes.length === 0;
        const arrival = placeNewParagraphs(sent, sources, lastSent, [
          isSame
            ? sources[source.key].slice(source.start, source.end)
            : newParagraphMarkdown(
                received[0].paragraphs[0],
                received[0].pieces.filter((piece) => !isRemovedPiece(piece)),
                workspace.liveTokens,
              ),
        ]);
        push(
          {
            kind: arrival === undefined ? 'UNPLACED' : 'MOVED',
            isTracked: false,
            key: arrival?.key ?? source.key,
            before: '',
            removed: readable(text),
            added: displayText(
              received[0].pieces.filter((piece) => !isRemovedPiece(piece)),
            ),
            after: '',
            splices: arrival === undefined ? [] : [removal, arrival],
            removedTokens: [],
            ...(arrival === undefined
              ? {
                  detail:
                    'It was moved to where the paper has no running text.',
                }
              : {}),
          },
          position,
        );
        return;
      }
    }
    for (const change of comparison.changes) {
      push(changeItem(change, comparison, own, workspace), position);
    }
    for (const equation of comparison.equations) {
      push(
        equationItem(equation, comparison, own, sources, valueNames),
        position,
      );
    }
    for (const look of comparison.looks) {
      push(lookItem(look, comparison, own, sources), position);
    }
    const joined = received[received.length - 1].joinsNext;
    const nextMatch = matches[position + 1];
    if (joined !== undefined && nextMatch !== undefined) {
      push(
        joinItem(
          joined,
          comparison,
          own,
          nextMatch.sent.map((index) => sent[index]),
          compared[position + 1],
          workspace,
        ),
        position,
      );
    }
    lastSent = Math.max(lastSent, ...match.sent);
  });
  flushMissing(matches.length);

  const items = [
    ...(lostCount === 0
      ? []
      : [
          {
            draft: {
              kind: 'UNPLACED' as const,
              isTracked: false,
              before: '',
              removed: '',
              added: '',
              after: '',
              splices: [],
              removedTokens: [],
              detail: describeLostEquations(lostCount),
            },
            position: 0,
          },
        ]),
    ...joinMoves(
      lostCount === 0
        ? drafts
        : drafts.filter((draft) => !isOnlyEquations(draft)),
    ).map(({ draft, from }) => ({
      draft,
      position: order[drafts.indexOf(from)] ?? matches.length,
    })),
    ...commentItems(review, placeOf, sources, matches.length).map((draft) => ({
      draft: draft.item,
      position: draft.position,
    })),
    ...lossItems(review).map((draft) => ({
      draft,
      position: matches.length,
    })),
  ];
  return items.map(({ draft, position }, index): ReviewItem => {
    const { move: _move, ...item } = draft;
    return keepHiddenText(
      { ...item, id: `item-${index + 1}`, order: position },
      sentCopy.sources,
      hidden,
    );
  });
};
