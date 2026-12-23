import { type WordReview } from 'document-kit/word-review';

import { placeChange, type PlacedChange } from './changePlacement';
import { type LiveToken, type TextLook } from './insertedMarkdown';
import {
  lookInParagraphs,
  type ComparedParagraphs,
  type ParagraphChange,
} from './paragraphChanges';
import {
  isListText,
  isRunningText,
  newParagraphMarkdown,
  placeNewParagraphs,
  removeParagraph,
} from './paragraphPlacement';
import { BREAK, type StreamPiece } from './receivedGroups';
import {
  contextAround,
  displayText,
  originOf,
  readable,
  type DraftItem,
} from './reviewItemText';
import {
  type ReviewItemKind,
  type SentParagraph,
  type SourceSplice,
} from './wordReviewTypes';

const PROBLEMS: Record<string, string> = {
  LABEL:
    'Figure, table and section numbers are made when the paper is exported, so there is nothing to change in the text.',
  NOT_FOUND: 'The place could not be found in the paper.',
};

export const describeUnsourced = (
  sent: SentParagraph[],
  paragraph: SentParagraph | undefined,
): string => {
  if (paragraph?.source?.kind === 'CELL') {
    return 'A row, a column or a whole table was taken away. Take it out of the table itself if it should go.';
  }
  if (paragraph?.source !== undefined) {
    return 'A heading, a caption or a title was deleted. Delete it in the paper itself if it should go.';
  }
  const index = paragraph === undefined ? -1 : sent.indexOf(paragraph);
  if (paragraph?.text.includes('\uFFFC') === true) {
    return 'This is a picture or an equation. Change it in the paper itself.';
  }
  const first = sent.findIndex(
    ({ source }) => source !== undefined && source.kind !== 'TITLE',
  );
  if (index >= 0 && index < first) {
    return 'This is on the title page. Change it under Front matter.';
  }
  return 'The reference list is made from the references of the paper. Change the reference itself under References.';
};

export const splitAtBreaks = (pieces: StreamPiece[]): StreamPiece[][] => {
  const parts: StreamPiece[][] = [[]];
  for (const piece of pieces) {
    if (piece.isBreak) parts.push([]);
    else parts[parts.length - 1].push(piece);
  }
  return parts;
};

export const hasText = (pieces: StreamPiece[]): boolean =>
  pieces.some(({ isBreak, text }) => !isBreak && text.trim().length > 0);

// What a paper has no place for, said rather than dropped.
export const describeLeftOut = (
  pieces: StreamPiece[],
  review: WordReview,
): string | undefined => {
  const notes = pieces.flatMap(({ piece }) =>
    piece?.kind === 'note'
      ? [review.notes.find(({ id }) => id === piece.noteId)?.text ?? '']
      : [],
  );
  const hasPicture = pieces.some(
    ({ piece }) => piece?.kind === 'picture' || piece?.kind === 'object',
  );
  const parts = [
    ...notes.map(
      (note) => `A footnote was added, which the paper cannot hold: “${note}”.`,
    ),
    ...(hasPicture
      ? ['A picture was added. Add it as a figure under Assets.']
      : []),
  ];
  return parts.length === 0 ? undefined : parts.join(' ');
};

export const withDetail = (...details: (string | undefined)[]) => {
  const said = details.filter((detail) => detail !== undefined);
  return said.length === 0 ? {} : { detail: said.join(' ') };
};

// A number alone says little: which row and which column it is in.
const describeCell = (
  sent: SentParagraph[],
  { cell }: SentParagraph,
): string | undefined => {
  if (cell === undefined) return undefined;
  const textAt = (row: number, column: number): string => {
    const found = sent.find(
      ({ cell: other }) =>
        other?.table === cell.table &&
        other.row === row &&
        other.column === column,
    );
    return readable(found?.text ?? '').trim();
  };
  const row = cell.column === 0 ? '' : textAt(cell.row, 0);
  const column = cell.row === 0 ? '' : textAt(0, cell.column);
  const places = [
    ...(row === '' ? [] : [`row “${row}”`]),
    ...(column === '' ? [] : [`column “${column}”`]),
  ];
  return places.length === 0 ? undefined : `In ${places.join(', ')}.`;
};

export type ReviewWorkspace = {
  sent: SentParagraph[];
  // With what the file did not print blanked out.
  sources: Record<string, string>;
  review: WordReview;
  liveTokens: LiveToken[];
  // The source of moved text by how it was printed, so a citation in a moved
  // sentence is still the citation.
  movedSources: Map<string, string>;
};

export const changeItem = (
  change: ParagraphChange,
  compared: ComparedParagraphs,
  own: SentParagraph[],
  workspace: ReviewWorkspace,
): DraftItem | undefined => {
  const { sources, liveTokens, review, movedSources } = workspace;
  const { text, starts } = compared;
  const removed = text.slice(change.start, change.end);
  const context = contextAround(text, change.start, change.end);
  const base = {
    ...originOf(change),
    ...context,
    removed: readable(removed),
    added: displayText(change.inserted),
    removedTokens: [] as string[],
    splices: [] as SourceSplice[],
  };
  const leftOut = describeLeftOut(change.inserted, review);
  let first = starts.length - 1;
  while (first > 0 && starts[first] > change.start) first -= 1;
  let last = first;
  while (last + 1 < starts.length && starts[last + 1] <= change.end) last += 1;
  const paragraph = own[first];
  const start = change.start - starts[first];
  const lookAt = (position: number): TextLook =>
    lookInParagraphs(own, starts, starts[first] + position);
  const key = paragraph.source?.key;
  const unplaced = (detail: string): DraftItem => ({
    ...base,
    kind: 'UNPLACED',
    ...(key === undefined ? {} : { key }),
    ...withDetail(detail, leftOut),
  });

  const isWholeText = (index: number): boolean =>
    change.start <= starts[index] &&
    change.end >= starts[index] + own[index].text.length &&
    own[index].text.length > 0;
  const whole = own.filter((_, index) => isWholeText(index));
  if (!hasText(change.inserted) && whole.length > 0) {
    const splices = whole.flatMap(
      (deleted) => removeParagraph(deleted, sources) ?? [],
    );
    const isOnlyWhole =
      splices.length === whole.length &&
      (last === first || whole.length >= last - first);
    if (isOnlyWhole) {
      return {
        ...base,
        kind: 'PARAGRAPH_DELETED',
        key: splices[0].key,
        splices,
        removedTokens: whole.flatMap(({ source }) =>
          (source?.spans ?? [])
            .filter(({ kind }) => kind !== 'TEXT' && kind !== 'LABEL')
            .map(({ sourceStart, sourceEnd }) =>
              sources[source?.key ?? ''].slice(sourceStart, sourceEnd),
            ),
        ),
        ...withDetail(leftOut),
      };
    }
    if (whole.some(({ source }) => source === undefined)) {
      return unplaced(describeUnsourced(workspace.sent, whole[0]));
    }
    if (paragraph.source?.kind === 'SECTION_HEADING' || last > first) {
      return unplaced(
        'A heading, a caption or a title was deleted. Delete it in the paper itself if it should go.',
      );
    }
  }

  if (last > first) {
    // The break between two paragraphs went, with or without words around it.
    const end = own[last];
    if (
      !isRunningText(paragraph) ||
      !isRunningText(end) ||
      paragraph.source?.key !== end.source?.key ||
      paragraph.source === undefined ||
      end.source === undefined
    ) {
      return unplaced(
        'Two parts were joined that the paper keeps apart, so this is for you to do by hand.',
      );
    }
    const source = sources[paragraph.source.key];
    const placeBefore = placeChange(
      paragraph,
      sources,
      { start, end: paragraph.text.length, inserted: change.inserted },
      liveTokens,
      lookAt,
    );
    const placeAfter = placeChange(
      end,
      sources,
      { start: 0, end: change.end - starts[last], inserted: [] },
      liveTokens,
      (position) => lookInParagraphs(own, starts, starts[last] + position),
    );
    const from = placeBefore.splices[0]?.start ?? paragraph.source.end;
    const afterCut = placeAfter.splices[0];
    const textStart = end.source.spans[0]?.sourceStart ?? end.source.start;
    const to =
      change.end > starts[last] && afterCut !== undefined
        ? afterCut.end
        : textStart;
    return {
      ...base,
      kind:
        removed === BREAK && !hasText(change.inserted)
          ? 'PARAGRAPHS_JOINED'
          : 'REPLACED',
      key: paragraph.source.key,
      splices: [
        {
          key: paragraph.source.key,
          start: from,
          end: Math.max(from, to),
          text: `${placeBefore.splices[0]?.text ?? ''}${
            /\s$/.test(source.slice(0, from)) ||
            displayText(change.inserted).length > 0
              ? ''
              : ' '
          }`,
        },
      ],
      ...withDetail(leftOut),
    };
  }

  const end = change.end - starts[first];
  const parts = splitAtBreaks(change.inserted);
  if (parts.length > 1) {
    const isAtEnd = start === paragraph.text.length && end === start;
    const isAtStart = end === 0 && !isAtEnd;
    if (!isAtEnd && !isAtStart) {
      // A paragraph cut in two, perhaps with words added at the cut.
      if (paragraph.source === undefined || !isRunningText(paragraph)) {
        return unplaced(
          paragraph.source === undefined
            ? describeUnsourced(workspace.sent, paragraph)
            : 'A caption, a title or a table cell was cut in two. The paper keeps it in one piece.',
        );
      }
      const placed = placeChange(
        paragraph,
        sources,
        { start, end, inserted: parts[0] },
        liveTokens,
        lookAt,
      );
      const splice = placed.splices[0];
      if (splice === undefined || placed.caution !== undefined) {
        return toItem(base, 'REPLACED', placed, key, leftOut);
      }
      const rest = parts
        .slice(1)
        .map((part) => placedText(part, workspace))
        .join('\n\n');
      return {
        ...base,
        kind: hasText(change.inserted) ? 'INSERTED' : 'PARAGRAPH_SPLIT',
        key: splice.key,
        splices: [{ ...splice, text: `${splice.text}\n\n${rest}` }],
        ...withDetail(leftOut),
      };
    }
    if (!hasText(change.inserted)) return undefined;
    const inline = isAtEnd ? parts[0] : parts[parts.length - 1];
    const added = (isAtEnd ? parts.slice(1) : parts.slice(0, -1)).filter(
      hasText,
    );
    const markdown = added.map((part) => {
      const moved =
        change.move === undefined
          ? undefined
          : movedSources.get(displayText(part).trim());
      return moved ?? newParagraphMarkdown(part[0].paragraph, part, liveTokens);
    });
    const index = workspace.sent.indexOf(paragraph);
    const splice = isAtEnd
      ? placeNewParagraphs(workspace.sent, sources, index, markdown)
      : paragraph.source !== undefined && isRunningText(paragraph)
        ? {
            key: paragraph.source.key,
            start: paragraph.source.start,
            end: paragraph.source.start,
            text: `${markdown.join('\n\n')}${
              paragraph.source.kind === 'LIST_ITEM' &&
              isListText(markdown[markdown.length - 1])
                ? '\n'
                : '\n\n'
            }`,
          }
        : placeNewParagraphs(workspace.sent, sources, index - 1, markdown);
    const placedInline = hasText(inline)
      ? placeChange(
          paragraph,
          sources,
          { start, end, inserted: inline },
          liveTokens,
          lookAt,
        )
      : undefined;
    if (added.length === 0 && placedInline !== undefined) {
      return toItem(base, 'INSERTED', placedInline, key, leftOut);
    }
    if (splice === undefined) {
      return unplaced(
        'There is no running text here to put a new paragraph in.',
      );
    }
    return {
      ...base,
      kind: placedInline === undefined ? 'PARAGRAPH_ADDED' : 'INSERTED',
      key: splice.key,
      splices: [...(placedInline?.splices ?? []), splice],
      ...withDetail(leftOut),
    };
  }

  const cell = describeCell(workspace.sent, paragraph);
  const placed = placeChange(
    paragraph,
    sources,
    { start, end, inserted: change.inserted },
    liveTokens,
    lookAt,
  );
  if (
    change.move !== undefined &&
    placed.splices.length === 1 &&
    movedSources.has(displayText(change.inserted).trim())
  ) {
    const [splice] = placed.splices;
    const typed = displayText(change.inserted);
    const moved = movedSources.get(typed.trim()) ?? '';
    placed.splices = [
      {
        ...splice,
        text: `${/^\s*/.exec(typed)?.[0] ?? ''}${moved}${/\s*$/.exec(typed)?.[0] ?? ''}`,
      },
    ];
  }
  return toItem(
    base,
    change.end === change.start
      ? 'INSERTED'
      : change.inserted.length === 0
        ? 'DELETED'
        : 'REPLACED',
    placed,
    key,
    [cell, leftOut].filter((said) => said !== undefined).join(' ') || undefined,
    placed.problem === 'NOT_SOURCED'
      ? describeUnsourced(workspace.sent, paragraph)
      : undefined,
  );
};

const placedText = (
  pieces: StreamPiece[],
  { liveTokens }: ReviewWorkspace,
): string =>
  pieces.length === 0
    ? ''
    : newParagraphMarkdown(
        {
          ...pieces[0].paragraph,
          headingLevel: undefined,
          list: undefined,
        } as StreamPiece['paragraph'],
        pieces,
        liveTokens,
      );

const toItem = (
  base: Omit<DraftItem, 'kind'>,
  kind: ReviewItemKind,
  placed: PlacedChange,
  key: string | undefined,
  leftOut: string | undefined,
  problemDetail?: string,
): DraftItem =>
  placed.problem !== undefined
    ? {
        ...base,
        kind: 'UNPLACED',
        ...(key === undefined ? {} : { key }),
        ...withDetail(problemDetail ?? PROBLEMS[placed.problem], leftOut),
      }
    : {
        ...base,
        kind,
        ...(key === undefined ? {} : { key }),
        splices: placed.splices,
        removedTokens: placed.removedTokens,
        ...(placed.caution === undefined ? {} : { caution: placed.caution }),
        ...withDetail(placed.detail, leftOut),
      };
