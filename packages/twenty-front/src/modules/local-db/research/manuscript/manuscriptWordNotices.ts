import {
  wordInlinePieces,
  wordPlainText,
  type WordInlineContext,
} from './manuscriptWordInline';
import { decodeXml } from './manuscriptXml';

// What a Word file holds that the import leaves behind, or takes as final
// without a word. Shown before anything is imported, with the text itself: a
// supervisor's comment that vanishes silently is worse than one that has to be
// copied by hand.

export type WordFileNoticeDetail = {
  text: string;
  author?: string;
  // The passage a comment is attached to.
  quote?: string;
};

export type WordFileNotice = {
  id: string;
  // LOST stays behind in the file; ACCEPTED is applied without asking.
  outcome: 'LOST' | 'ACCEPTED';
  label: string;
  explanation: string;
  count: number;
  details: WordFileNoticeDetail[];
};

export type WordNoticeSources = {
  documentXml: string;
  commentsXml?: string;
  footnotesXml?: string;
  endnotesXml?: string;
  headerAndFooterXml?: string[];
};

const plainText = (xml: string, context: WordInlineContext = {}): string =>
  wordPlainText(wordInlinePieces(xml, context)).replace(/\s+/g, ' ').trim();

const shorten = (text: string, length = 160): string =>
  text.length <= length ? text : `${text.slice(0, length - 1).trimEnd()}…`;

const counted = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

const attribute = (tag: string, name: string): string | undefined => {
  const value = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  return value === undefined ? undefined : decodeXml(value);
};

const elementsOf = (
  xml: string,
  name: string,
): { tag: string; inner: string }[] =>
  [
    ...xml.matchAll(
      new RegExp(
        `(<${name}(?=[\\s>])(?:[^>"]|"[^"]*")*?(?<!/)>)([\\s\\S]*?)</${name}>`,
        'g',
      ),
    ),
  ].map((match) => ({ tag: match[1], inner: match[2] }));

const commentedPassage = (documentXml: string, id: string): string => {
  const start = new RegExp(
    `<w:commentRangeStart\\b[^>]*w:id="${id}"[^>]*>`,
  ).exec(documentXml);
  const end = new RegExp(`<w:commentRangeEnd\\b[^>]*w:id="${id}"[^>]*>`).exec(
    documentXml,
  );
  if (start === null || end === null || end.index < start.index) return '';
  return shorten(
    plainText(documentXml.slice(start.index + start[0].length, end.index)),
    100,
  );
};

const commentNotice = ({
  documentXml,
  commentsXml = '',
}: WordNoticeSources): WordFileNotice[] => {
  const details = elementsOf(commentsXml, 'w:comment').map(
    ({ tag, inner }): WordFileNoticeDetail => {
      const author = attribute(tag, 'w:author')?.trim();
      const id = attribute(tag, 'w:id') ?? '';
      const quote = /^-?\d+$/.test(id) ? commentedPassage(documentXml, id) : '';
      return {
        text: plainText(inner) || '(no text)',
        ...(author ? { author } : {}),
        ...(quote.length > 0 ? { quote } : {}),
      };
    },
  );
  return details.length === 0
    ? []
    : [
        {
          id: 'comments',
          outcome: 'LOST',
          label: counted(details.length, 'comment'),
          explanation:
            'Comments are not imported. Keep the Word file, or copy what you need from here.',
          count: details.length,
          details,
        },
      ];
};

const noteNotice = (
  id: 'footnotes' | 'endnotes',
  xml = '',
): WordFileNotice[] => {
  const element = id === 'footnotes' ? 'w:footnote' : 'w:endnote';
  const details = elementsOf(xml, element)
    // Word keeps the separator line above the notes as notes of its own.
    .filter(({ tag }) => !/\sw:type="(?!normal)/.test(tag))
    .map(({ inner }) => ({ text: plainText(inner) }))
    .filter(({ text }) => text.length > 0);
  return details.length === 0
    ? []
    : [
        {
          id,
          outcome: 'LOST',
          label: counted(details.length, id.slice(0, -1)),
          explanation:
            'Neither the note nor its number in the text is imported.',
          count: details.length,
          details,
        },
      ];
};

type Change = { id: number; tag: string; inner: string };

const changeNotice = (
  id: string,
  changes: Change[],
  label: (count: number) => string,
  explanation: string,
): WordFileNotice[] => {
  if (changes.length === 0) return [];
  // One edit that crosses paragraphs is stored in pieces, side by side.
  const details = changes
    .map(({ tag, inner }) => {
      const author = attribute(tag, 'w:author')?.trim();
      return {
        text: shorten(plainText(inner.replace(/<(\/?)w:delText\b/g, '<$1w:t'))),
        ...(author ? { author } : {}),
      };
    })
    .filter(({ text }) => text.length > 0);
  return [
    {
      id,
      outcome: 'ACCEPTED',
      label: label(changes.length),
      explanation,
      count: changes.length,
      details,
    },
  ];
};

const trackedChangeNotices = (documentXml: string): WordFileNotice[] => {
  const changesIn = (name: string): Change[] =>
    elementsOf(documentXml, name)
      .map((element, index) => ({ id: index, ...element }))
      .filter(
        ({ inner }) =>
          /<w:(?:t|delText|drawing|tab|sym)\b/.test(inner) ||
          inner.includes('<m:oMath'),
      );
  const formatting = (
    documentXml.match(
      /<w:(?:rPrChange|pPrChange|tblPrChange|sectPrChange)\b/g,
    ) ?? []
  ).length;
  return [
    ...changeNotice(
      'insertions',
      changesIn('w:ins'),
      (count) => counted(count, 'tracked insertion'),
      'The added text is imported as if it had been accepted.',
    ),
    ...changeNotice(
      'deletions',
      changesIn('w:del'),
      (count) => counted(count, 'tracked deletion'),
      'The deleted text is left out as if the deletion had been accepted.',
    ),
    ...changeNotice(
      'moves',
      changesIn('w:moveTo'),
      (count) => counted(count, 'tracked move'),
      'Moved text is imported once, at its new place.',
    ),
    ...(formatting === 0
      ? []
      : [
          {
            id: 'formatting-changes',
            outcome: 'ACCEPTED' as const,
            label: counted(formatting, 'tracked formatting change'),
            explanation: 'The new formatting is used.',
            count: formatting,
            details: [],
          },
        ]),
  ];
};

const otherLosses = ({
  documentXml,
  headerAndFooterXml = [],
}: WordNoticeSources): WordFileNotice[] => {
  const losses: WordFileNotice[] = [];
  const addLoss = (
    id: string,
    count: number,
    label: string,
    explanation: string,
    details: WordFileNoticeDetail[] = [],
  ) => {
    if (count > 0) {
      losses.push({ id, outcome: 'LOST', label, explanation, count, details });
    }
  };
  const withoutFallback = documentXml.replace(
    /<mc:Fallback\b[^>]*>[\s\S]*?<\/mc:Fallback>/g,
    '',
  );

  const highlights = elementsOf(withoutFallback, 'w:r')
    .filter(({ inner }) => /<w:highlight\b(?![^>]*"none")/.test(inner))
    .map(({ inner }) => ({ text: shorten(plainText(inner)) }))
    .filter(({ text }) => text.length > 0);
  addLoss(
    'highlights',
    highlights.length,
    counted(highlights.length, 'highlighted passage'),
    'The text is imported without its highlighting.',
    highlights,
  );

  const objects = (withoutFallback.match(/<o:OLEObject\b/g) ?? []).length;
  addLoss(
    'objects',
    objects,
    counted(objects, 'embedded object'),
    'Equations from MathType or the old equation editor and embedded sheets are not read. Retype them, or convert them to Word equations first.',
  );

  const charts = (
    withoutFallback.match(
      /<a:graphicData\b[^>]*uri="[^"]*\/(?:chart|chartex|diagram)"/g,
    ) ?? []
  ).length;
  addLoss(
    'charts',
    charts,
    counted(charts, 'Word chart or diagram', 'Word charts and diagrams'),
    'Only pictures are imported. Save these as pictures in Word first.',
  );

  const boxes = elementsOf(withoutFallback, 'w:txbxContent')
    .map(({ inner }) => ({ text: shorten(plainText(inner)) }))
    .filter(({ text }) => text.length > 0);
  if (boxes.length > 0) {
    losses.push({
      id: 'text-boxes',
      outcome: 'ACCEPTED',
      label: counted(boxes.length, 'text box', 'text boxes'),
      explanation:
        'Their text joins the paragraph they are anchored to. Check where it ended up.',
      count: boxes.length,
      details: boxes,
    });
  }

  const margins = [
    ...new Set(
      headerAndFooterXml
        .map((xml) =>
          // The page number itself is a field and prints again on export.
          plainText(xml).replace(
            /^(?:page\s*)?\d*(?:\s*(?:of|\/)\s*\d+)?$/i,
            '',
          ),
        )
        .filter((text) => text.length > 0),
    ),
  ].map((text) => ({ text: shorten(text) }));
  addLoss(
    'headers-and-footers',
    margins.length,
    counted(margins.length, 'header or footer', 'headers and footers'),
    'Page headers and footers are not imported.',
    margins,
  );
  return losses;
};

export const collectWordFileNotices = (
  sources: WordNoticeSources,
): WordFileNotice[] => [
  ...commentNotice(sources),
  ...noteNotice('footnotes', sources.footnotesXml),
  ...noteNotice('endnotes', sources.endnotesXml),
  ...otherLosses(sources),
  ...trackedChangeNotices(sources.documentXml),
];
