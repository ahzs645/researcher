import { diffInline, INLINE_PIECES, isFillerText } from './alignBlocks';
import { MATH_NAMESPACE, WORD_NAMESPACE, wordChild } from './wordPackage';

// The text of one Word paragraph, taken apart into pieces that can be crossed
// out one by one, and put together again as insertions and deletions.

export type RevisionStamp = { author: string; date: string };

export type RevisionWriter = {
  document: Document;
  stamp: RevisionStamp;
  nextId: () => string;
};

export type RevisionElement = 'ins' | 'del';

type WordToken = {
  key: string;
  isBlank: boolean;
  isFiller: boolean;
  // Of a run, or of the paragraph itself, like an equation.
  isInRun: boolean;
  // Text is cut into words; anything else stays whole.
  text: string | null;
  element: Element;
  runProperties: Element | undefined;
  link: Element | null;
  linkKey: string;
};

const serialize = (node: Element | undefined | null): string =>
  node === undefined || node === null
    ? ''
    : new XMLSerializer().serializeToString(node);

export const createWordElement = (
  { document }: Pick<RevisionWriter, 'document'>,
  name: string,
): Element => document.createElementNS(WORD_NAMESPACE, `w:${name}`);

export const createRevision = (
  writer: RevisionWriter,
  name: RevisionElement | 'pPrChange',
): Element => {
  const element = createWordElement(writer, name);
  element.setAttributeNS(WORD_NAMESPACE, 'w:id', writer.nextId());
  element.setAttributeNS(WORD_NAMESPACE, 'w:author', writer.stamp.author);
  element.setAttributeNS(WORD_NAMESPACE, 'w:date', writer.stamp.date);
  return element;
};

const isWord = (element: Element, name: string): boolean =>
  element.namespaceURI === WORD_NAMESPACE && element.localName === name;

export const isMath = (element: Element): boolean =>
  element.namespaceURI === MATH_NAMESPACE &&
  ['oMath', 'oMathPara'].includes(element.localName);

const runTokens = (
  run: Element,
  link: Element | null,
  linkKey: string,
  keyOf: (element: Element) => string,
): WordToken[] => {
  const runProperties = wordChild(run, 'rPr');
  const style = `${linkKey}|${serialize(runProperties)}|`;
  return Array.from(run.children)
    .filter((child) => !isWord(child, 'rPr'))
    .flatMap((element): WordToken[] => {
      const shared = { isInRun: true, element, runProperties, link, linkKey };
      return isWord(element, 't')
        ? ((element.textContent ?? '').match(INLINE_PIECES) ?? []).map(
            (text) => ({
              ...shared,
              text,
              key: `${style}${text}`,
              isBlank: text.trim().length === 0,
              isFiller: isFillerText(text),
            }),
          )
        : [
            {
              ...shared,
              text: null,
              key: `${style}${keyOf(element)}`,
              isBlank: false,
              isFiller: false,
            },
          ];
    });
};

export const paragraphTokens = (
  paragraph: Element,
  // Of a picture or an equation: what it shows, whatever it is called.
  keyOf: (element: Element) => string,
): WordToken[] =>
  Array.from(paragraph.children)
    .filter((child) => !isWord(child, 'pPr'))
    .flatMap((child): WordToken[] => {
      if (isWord(child, 'r')) return runTokens(child, null, '', keyOf);
      if (isWord(child, 'hyperlink')) {
        const shell = child.cloneNode(false) as Element;
        const linkKey = keyOf(shell);
        return Array.from(child.children).flatMap((run) =>
          runTokens(run, child, linkKey, keyOf),
        );
      }
      return [
        {
          key: keyOf(child),
          isBlank: false,
          isFiller: false,
          isInRun: false,
          text: null,
          element: child,
          runProperties: undefined,
          link: null,
          linkKey: '',
        },
      ];
    });

// Neighbours that `isTogether` accepts, as groups.
const groupBy = <TItem>(
  items: TItem[],
  isTogether: (first: TItem, second: TItem) => boolean,
): TItem[][] => {
  const groups: TItem[][] = [];
  for (const item of items) {
    const group = groups.at(-1);
    if (group !== undefined && isTogether(group[0], item)) group.push(item);
    else groups.push([item]);
  }
  return groups;
};

const buildRun = (
  writer: RevisionWriter,
  tokens: WordToken[],
  isDeleted: boolean,
): Element => {
  const run = createWordElement(writer, 'r');
  const { runProperties } = tokens[0];
  if (runProperties !== undefined) {
    run.appendChild(writer.document.importNode(runProperties, true));
  }
  for (const pieces of groupBy(
    tokens,
    (first, second) => first.text !== null && second.text !== null,
  )) {
    if (pieces[0].text === null) {
      run.appendChild(writer.document.importNode(pieces[0].element, true));
      continue;
    }
    const text = createWordElement(writer, isDeleted ? 'delText' : 't');
    text.setAttributeNS(
      'http://www.w3.org/XML/1998/namespace',
      'xml:space',
      'preserve',
    );
    text.textContent = pieces.map((piece) => piece.text ?? '').join('');
    run.appendChild(text);
  }
  return run;
};

export const appendTokens = (
  writer: RevisionWriter,
  paragraph: Element,
  tokens: WordToken[],
  revision: RevisionElement | null,
): void => {
  for (const linked of groupBy(
    tokens,
    (first, second) =>
      first.linkKey === second.linkKey &&
      (first.link === null) === (second.link === null),
  )) {
    const elements = groupBy(
      linked,
      (first, second) =>
        first.isInRun &&
        second.isInRun &&
        serialize(first.runProperties) === serialize(second.runProperties),
    ).map((run) =>
      run[0].isInRun
        ? buildRun(writer, run, revision === 'del')
        : writer.document.importNode(run[0].element, true),
    );
    let target = paragraph;
    const { link } = linked[0];
    if (link !== null) {
      target = writer.document.importNode(link, false) as Element;
      paragraph.appendChild(target);
    }
    if (revision !== null) {
      const change = createRevision(writer, revision);
      target.appendChild(change);
      target = change;
    }
    for (const element of elements) target.appendChild(element);
  }
};

export const appendInlineChanges = (
  writer: RevisionWriter,
  paragraph: Element,
  before: WordToken[],
  after: WordToken[],
): void => {
  for (const { kind, tokens } of diffInline(before, after, {
    keyOf: ({ key }) => key,
    isBlank: ({ isBlank }) => isBlank,
    isFiller: ({ isFiller }) => isFiller,
  })) {
    appendTokens(
      writer,
      paragraph,
      tokens,
      kind === 'SAME' ? null : kind === 'ADDED' ? 'ins' : 'del',
    );
  }
};
