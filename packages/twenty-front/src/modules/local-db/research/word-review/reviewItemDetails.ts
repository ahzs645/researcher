import { ommlToLatex } from '@/local-db/research/manuscript/manuscriptOmml';
import {
  type ReviewParagraph,
  type WordReview,
} from 'document-kit/word-review';

import {
  type ComparedParagraphs,
  type EquationChange,
  type LookChange,
} from './paragraphChanges';
import { contextAround, originOf, type DraftItem } from './reviewItemText';
import { insertionPlace, removedRange } from './sourcePlacement';
import { describeValueInEquation, findValueNamesInMath } from './valueTokens';
import { type SentParagraph } from './wordReviewTypes';

const paragraphAt = (
  { starts }: ComparedParagraphs,
  own: SentParagraph[],
  position: number,
): { paragraph: SentParagraph; start: number } => {
  let index = starts.length - 1;
  while (index > 0 && starts[index] > position) index -= 1;
  return { paragraph: own[index], start: starts[index] };
};

export const equationItem = (
  change: EquationChange,
  compared: ComparedParagraphs,
  own: SentParagraph[],
  sources: Record<string, string>,
  valueNames: string[],
): DraftItem => {
  const { paragraph, start } = paragraphAt(compared, own, change.at);
  const local = change.at - start;
  const span = paragraph.source?.spans.find(
    ({ printedStart, printedEnd }) =>
      printedStart <= local && local < printedEnd,
  );
  const source = paragraph.source;
  const token =
    source === undefined || span === undefined
      ? ''
      : sources[source.key].slice(span.sourceStart, span.sourceEnd);
  const latex = ommlToLatex(change.piece.piece?.math ?? '');
  const delimiter = /^\$*/.exec(token)?.[0] ?? '';
  // Word holds the figure a number came to, not its name.
  const numbers = findValueNamesInMath(token).filter((name) =>
    valueNames.includes(name),
  );
  const proposed = `${delimiter}${latex}${delimiter}`;
  return {
    ...originOf(change),
    kind: source === undefined || token === '' ? 'UNPLACED' : 'REPLACED',
    ...contextAround(compared.text, change.at, change.at + 1),
    removed: token,
    added: proposed,
    splices:
      source === undefined ||
      span === undefined ||
      latex.length === 0 ||
      numbers.length > 0
        ? []
        : [
            {
              key: source.key,
              start: span.sourceStart,
              end: span.sourceEnd,
              text: proposed,
            },
          ],
    removedTokens: [],
    caution:
      numbers.length > 0
        ? { kind: 'VALUE', token, valueName: numbers[0] }
        : { kind: 'EQUATION', token },
    ...(numbers.length > 0 ? { detail: describeValueInEquation(numbers) } : {}),
    ...(source === undefined || source.key.endsWith('/content')
      ? {}
      : { key: source.key }),
    ...(source === undefined ? {} : { key: source.key }),
  };
};

const NOT_STORED =
  'Fonts, sizes and colours come from the journal format, so there is nothing to change in the text.';

export const lookItem = (
  look: LookChange,
  compared: ComparedParagraphs,
  own: SentParagraph[],
  sources: Record<string, string>,
): DraftItem | undefined => {
  const { paragraph, start } = paragraphAt(compared, own, look.start);
  const text = compared.text.slice(look.start, look.end);
  if (text.trim().length === 0) return undefined;
  const changesText =
    look.before.bold !== look.after.bold ||
    look.before.italic !== look.after.italic ||
    look.before.script !== look.after.script;
  const words = changesText
    ? [
        ...(look.before.bold === look.after.bold
          ? []
          : [look.after.bold ? 'made bold' : 'no longer bold']),
        ...(look.before.italic === look.after.italic
          ? []
          : [look.after.italic ? 'made italic' : 'no longer italic']),
        ...(look.before.script === look.after.script
          ? []
          : [
              look.after.script === undefined
                ? 'no longer raised or lowered'
                : look.after.script === 'superscript'
                  ? 'raised'
                  : 'lowered',
            ]),
      ].join(', ')
    : look.changed.join(', ');
  // Only the letters of a caption or heading; its look is the format's.
  const { source } = paragraph;
  const isStored =
    changesText &&
    source !== undefined &&
    source.key.endsWith('/content') &&
    source.kind !== 'HEADING';
  const range = isStored
    ? removedRange(
        sources[source.key],
        source.spans,
        source,
        look.start - start,
        look.end - start,
        true,
      )
    : undefined;
  const markup = (): [string, string] => {
    const gainsScript =
      look.after.script !== undefined &&
      look.after.script !== look.before.script;
    const sign = `${look.after.bold && !look.before.bold ? '**' : ''}${look.after.italic && !look.before.italic ? '*' : ''}`;
    const tag = look.after.script === 'superscript' ? 'sup' : 'sub';
    return gainsScript ? [`${sign}<${tag}>`, `</${tag}>${sign}`] : [sign, sign];
  };
  const base = {
    ...originOf(look),
    ...contextAround(compared.text, look.start, look.end),
    removed: '',
    added: text,
    removedTokens: [],
    ...(source === undefined ? {} : { key: source.key }),
  };
  const [opening, closing] = markup();
  const gains = opening.length > 0;
  const loses =
    (look.before.bold && !look.after.bold) ||
    (look.before.italic && !look.after.italic) ||
    (look.before.script !== undefined && look.after.script === undefined);
  if (
    range === undefined ||
    source === undefined ||
    range.closers.length + range.openers.length > 0 ||
    (gains && loses)
  ) {
    return {
      ...base,
      kind: 'FORMATTED',
      splices: [],
      detail: `${words}. ${changesText ? 'Set it in the text yourself if you want it.' : NOT_STORED}`,
    };
  }
  const content = sources[source.key];
  const inner = content.slice(range.start, range.end);
  if (gains) {
    const innerStart = range.start + inner.length - inner.trimStart().length;
    const innerEnd = range.start + inner.trimEnd().length;
    return {
      ...base,
      kind: 'FORMATTED',
      // Two small additions, so an edit to the words in between still fits.
      splices: [
        { key: source.key, start: innerStart, end: innerStart, text: opening },
        { key: source.key, start: innerEnd, end: innerEnd, text: closing },
      ],
      detail: words,
    };
  }
  // Taking the marks away needs them right around the words.
  const outer = removedRange(
    content,
    source.spans,
    source,
    look.start - start,
    look.end - start,
    false,
  );
  const hasMarks = outer !== undefined && outer.start < range.start;
  return {
    ...base,
    kind: 'FORMATTED',
    splices: hasMarks
      ? [
          { key: source.key, start: outer.start, end: range.start, text: '' },
          { key: source.key, start: range.end, end: outer.end, text: '' },
        ]
      : [],
    detail: hasMarks
      ? words
      : `${words}. Set it in the text yourself if you want it.`,
  };
};

export const commentItems = (
  review: WordReview,
  placeOf: Map<
    ReviewParagraph,
    { compared: ComparedParagraphs; own: SentParagraph[]; position: number }
  >,
  sources: Record<string, string>,
  lastPosition: number,
): Array<{ item: DraftItem; position: number }> =>
  review.comments.map((comment) => {
    const { range } = comment;
    const paragraph =
      range === undefined
        ? undefined
        : review.paragraphs[range.start.paragraph];
    const place = paragraph === undefined ? undefined : placeOf.get(paragraph);
    const quoteOf = (): string => {
      if (range === undefined || paragraph === undefined) return '';
      return review.paragraphs
        .slice(range.start.paragraph, range.end.paragraph + 1)
        .map((own) => {
          const text = own.pieces.map((piece) => piece.text).join('');
          return text.slice(
            own.index === range.start.paragraph ? range.start.offset : 0,
            own.index === range.end.paragraph ? range.end.offset : undefined,
          );
        })
        .join('\n')
        .replaceAll('\uFFFC', '[equation]')
        .trim();
    };
    const quote = quoteOf();
    let anchor: NonNullable<DraftItem['comment']>['anchor'];
    let context = { before: '', after: '' };
    if (range !== undefined && place !== undefined && paragraph !== undefined) {
      const { compared, own } = place;
      const positions = compared.positions.get(paragraph) ?? [];
      const from = positions[range.start.offset] ?? 0;
      const { paragraph: sent, start } = paragraphAt(compared, own, from);
      // A comment over several paragraphs hangs on the first of them.
      const to =
        range.end.paragraph === range.start.paragraph
          ? (positions[range.end.offset] ?? from)
          : start + sent.text.length;
      const localStart = Math.min(from - start, sent.text.length);
      const localEnd = Math.min(
        Math.max(localStart, to - start),
        sent.text.length,
      );
      context = contextAround(
        compared.text,
        start + localStart,
        start + localEnd,
      );
      if (sent.source !== undefined) {
        const { source } = sent;
        const removed =
          localEnd > localStart
            ? removedRange(
                sources[source.key],
                source.spans,
                source,
                localStart,
                localEnd,
                true,
              )
            : undefined;
        const at = insertionPlace(
          source.spans,
          source,
          localStart,
          undefined,
          () => ({ bold: false, italic: false }),
        ).at;
        anchor = {
          key: source.key,
          start: removed?.start ?? at,
          end: removed?.end ?? at,
        };
      }
    }
    return {
      position: place?.position ?? lastPosition,
      item: {
        kind: 'COMMENT' as const,
        ...(comment.author === undefined ? {} : { author: comment.author }),
        ...(comment.date === undefined ? {} : { date: comment.date }),
        isTracked: true,
        ...(anchor === undefined ? {} : { key: anchor.key }),
        ...context,
        removed: '',
        added: quote,
        splices: [],
        removedTokens: [],
        ...(anchor === undefined && comment.parentId === undefined
          ? {
              detail:
                'Its place is not in the text of the paper, so it goes with the paper as a whole.',
            }
          : {}),
        comment: {
          fileId: comment.id,
          ...(comment.parentId === undefined
            ? {}
            : { parentFileId: comment.parentId }),
          text: comment.text,
          isResolved: comment.resolved,
          ...(comment.initials === undefined
            ? {}
            : { initials: comment.initials }),
          ...(anchor === undefined ? {} : { anchor }),
          quote,
        },
      },
    };
  });

const LOSSES: Record<string, string> = {
  textBox:
    'This text is in a text box, which has no place in the paper. Copy it from here if you need it.',
  embeddedDocument: 'Open the file in Word to read it.',
  headerFooter:
    'This is in a header, a footer or a footnote, which the paper does not hold.',
  layout: 'The page layout comes from the journal format.',
  unreadable: 'Part of the file could not be read.',
};

export const lossItems = (review: WordReview): DraftItem[] =>
  review.losses.map((loss) => ({
    kind: 'UNPLACED',
    isTracked: loss.author !== undefined,
    ...(loss.author === undefined ? {} : { author: loss.author }),
    before: '',
    removed: '',
    added: loss.text,
    after: '',
    splices: [],
    removedTokens: [],
    detail: LOSSES[loss.kind],
  }));
