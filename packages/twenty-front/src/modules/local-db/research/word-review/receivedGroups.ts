import {
  type ReviewParagraph,
  type ReviewPiece,
  type Revision,
} from 'document-kit/word-review';

// The file as one stream of pieces, cut where the reviewer started from a
// paragraph of their own. Paragraphs split with tracking on are still one
// here; the new break is a piece like any other.

export const BREAK = '\u2029';

export type StreamPiece = {
  text: string;
  isBreak: boolean;
  piece?: ReviewPiece;
  revisions: readonly Revision[];
  paragraph: ReviewParagraph;
  // Where the piece starts in its paragraph, everything counted.
  offset: number;
};

export type ReceivedGroup = {
  paragraphs: ReviewParagraph[];
  pieces: StreamPiece[];
  // The text before any tracked change.
  original: string;
  // The break after it was taken away, so it runs on into the next.
  joinsNext?: Revision;
};

export const isAddedPiece = ({
  revisions,
}: Pick<StreamPiece, 'revisions'>): boolean =>
  revisions.some(({ kind }) => kind === 'insert' || kind === 'moveTo');

export const isRemovedPiece = ({
  revisions,
}: Pick<StreamPiece, 'revisions'>): boolean =>
  revisions.some(({ kind }) => kind === 'delete' || kind === 'moveFrom');

const isSameCell = (first: ReviewParagraph, second: ReviewParagraph) =>
  first.place.kind === 'body'
    ? second.place.kind === 'body'
    : second.place.kind === 'cell' &&
      first.place.table === second.place.table &&
      first.place.row === second.place.row &&
      first.place.column === second.place.column;

// The end of a moved paragraph often stands outside the named range of the
// move, but it moved with its words.
const breakRevisionsOf = ({
  breakRevisions,
  pieces,
}: ReviewParagraph): readonly Revision[] =>
  breakRevisions.map((revision) => {
    if (
      revision.move !== undefined ||
      (revision.kind !== 'moveFrom' && revision.kind !== 'moveTo')
    ) {
      return revision;
    }
    const move = pieces
      .flatMap(({ revisions }) => revisions)
      .findLast(({ kind }) => kind === revision.kind)?.move;
    return move === undefined ? revision : { ...revision, move };
  });

export const groupReceivedParagraphs = (
  paragraphs: readonly ReviewParagraph[],
): ReceivedGroup[] => {
  const groups: ReceivedGroup[] = [];
  let open: ReceivedGroup | undefined;
  paragraphs.forEach((paragraph, index) => {
    open ??= { paragraphs: [], pieces: [], original: '' };
    open.paragraphs.push(paragraph);
    let offset = 0;
    for (const piece of paragraph.pieces) {
      const added = {
        text: piece.text,
        isBreak: false,
        piece,
        revisions: piece.revisions,
        paragraph,
        offset,
      };
      open.pieces.push(added);
      if (!isAddedPiece(added)) open.original += piece.text;
      offset += piece.text.length;
    }
    const next = paragraphs[index + 1];
    const breakRevisions = breakRevisionsOf(paragraph);
    const breakPiece = {
      text: BREAK,
      isBreak: true,
      revisions: breakRevisions,
      paragraph,
      offset,
    };
    const continues = next !== undefined && isSameCell(paragraph, next);
    if (isAddedPiece(breakPiece) && continues) {
      open.pieces.push(breakPiece);
      return;
    }
    const removal = breakRevisions.find(
      ({ kind }) => kind === 'delete' || kind === 'moveFrom',
    );
    if (removal !== undefined && continues) open.joinsNext = removal;
    groups.push(open);
    open = undefined;
  });
  if (open !== undefined) groups.push(open);
  return groups;
};
