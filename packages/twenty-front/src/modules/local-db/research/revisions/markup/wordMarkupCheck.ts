import { canonicalWordXml } from './wordCanonical';
import {
  openWordPackage,
  relationshipTargets,
  WORD_NAMESPACE,
  wordChild,
  wordChildren,
  type WordPackage,
} from './wordPackage';

// What Word does on “Accept all” and “Reject all”, done here, to prove that a
// marked-up file holds exactly the two versions it was made from.

export type RevisionChoice = 'ACCEPT' | 'REJECT';

const elementsNamed = (root: Element, name: string): Element[] =>
  Array.from(root.getElementsByTagNameNS(WORD_NAMESPACE, name));

const unwrap = (element: Element): void =>
  element.replaceWith(...Array.from(element.childNodes));

const serialize = (element: Element | undefined): string =>
  element === undefined ? '' : new XMLSerializer().serializeToString(element);

export const resolveRevisions = (body: Element, choice: RevisionChoice) => {
  const [kept, dropped] =
    choice === 'ACCEPT' ? (['ins', 'del'] as const) : (['del', 'ins'] as const);
  const marksOf = (paragraph: Element) => {
    const properties = wordChild(paragraph, 'pPr');
    return properties === undefined ? undefined : wordChild(properties, 'rPr');
  };

  for (const row of elementsNamed(body, 'tr')) {
    const properties = wordChild(row, 'trPr');
    if (properties === undefined) continue;
    if (wordChild(properties, dropped) !== undefined) row.remove();
    else wordChild(properties, kept)?.remove();
  }
  for (const table of elementsNamed(body, 'tbl')) {
    if (wordChildren(table, 'tr').length === 0) table.remove();
  }
  for (const change of elementsNamed(body, 'pPrChange')) {
    const properties = change.parentElement;
    if (properties === null) continue;
    const old = wordChild(change, 'pPr');
    change.remove();
    if (choice === 'ACCEPT' || old === undefined) continue;
    const mark = wordChild(properties, 'rPr');
    properties.replaceChildren(
      ...Array.from(old.children),
      ...(mark === undefined ? [] : [mark]),
    );
  }
  const joined = elementsNamed(body, 'p').filter((paragraph) => {
    const marks = marksOf(paragraph);
    return marks !== undefined && wordChild(marks, dropped) !== undefined;
  });
  for (const paragraph of elementsNamed(body, 'p')) {
    const marks = marksOf(paragraph);
    if (marks === undefined) continue;
    wordChild(marks, 'ins')?.remove();
    wordChild(marks, 'del')?.remove();
    if (marks.children.length === 0) marks.remove();
  }
  for (const revision of [
    ...elementsNamed(body, 'ins'),
    ...elementsNamed(body, 'del'),
  ]) {
    if (revision.localName === dropped) revision.remove();
    else unwrap(revision);
  }
  for (const text of elementsNamed(body, 'delText')) {
    const plain = text.ownerDocument.createElementNS(WORD_NAMESPACE, 'w:t');
    for (const { name, value } of Array.from(text.attributes)) {
      plain.setAttribute(name, value);
    }
    plain.textContent = text.textContent;
    text.replaceWith(plain);
  }
  // A paragraph without its end runs on into the next one.
  for (const paragraph of joined) {
    const content = wordChildren(paragraph).filter(
      ({ localName, childNodes }) =>
        localName !== 'pPr' &&
        (localName !== 'hyperlink' || childNodes.length > 0),
    );
    const next = paragraph.nextElementSibling;
    if (content.length > 0 && next !== null && next.localName === 'p') {
      const properties = wordChild(next, 'pPr');
      if (properties === undefined) next.prepend(...content);
      else properties.after(...content);
    } else if (content.length > 0) continue;
    paragraph.remove();
  }
};

// Cutting a run in two changes nothing on paper, so neighbours that look the
// same are joined before two texts are compared.
const joinRuns = (parent: Element): void => {
  for (const child of wordChildren(parent)) {
    if (child.localName === 'hyperlink' && child.childNodes.length === 0) {
      child.remove();
      continue;
    }
    const previous = child.previousElementSibling;
    if (previous === null || previous.localName !== child.localName) continue;
    if (child.localName === 'hyperlink') {
      if (
        serialize(child.cloneNode(false) as Element) ===
        serialize(previous.cloneNode(false) as Element)
      ) {
        previous.append(...Array.from(child.children));
        child.remove();
      }
    } else if (
      child.localName === 'r' &&
      child.namespaceURI === WORD_NAMESPACE &&
      serialize(wordChild(child, 'rPr')) ===
        serialize(wordChild(previous, 'rPr'))
    ) {
      for (const piece of wordChildren(child)) {
        if (piece.localName === 'rPr') continue;
        const last = previous.lastElementChild;
        if (piece.localName === 't' && last?.localName === 't') {
          last.textContent = `${last.textContent}${piece.textContent}`;
        } else {
          previous.append(piece);
        }
      }
      child.remove();
    }
  }
  for (const child of wordChildren(parent, 'hyperlink')) joinRuns(child);
};

export const comparableWordText = (wordPackage: WordPackage): string => {
  const { body } = wordPackage;
  const targets = relationshipTargets(wordPackage);
  for (const paragraph of elementsNamed(body, 'p')) {
    const properties = wordChild(paragraph, 'pPr');
    if (properties?.childNodes.length === 0) properties.remove();
    for (const piece of wordChildren(paragraph, 'r')) {
      for (const text of wordChildren(piece, 't')) {
        text.setAttribute('xml:space', 'preserve');
        if (text.textContent === '') text.remove();
      }
      // A run without anything in it prints nothing.
      if (wordChildren(piece).every(({ localName }) => localName === 'rPr')) {
        piece.remove();
      }
    }
    joinRuns(paragraph);
  }
  return wordChildren(body)
    .filter(({ localName }) => localName !== 'sectPr')
    .map((block) => canonicalWordXml(block, targets))
    .join('\n');
};

export const resolvedWordText = (
  bytes: Uint8Array,
  choice: RevisionChoice,
): string => {
  const wordPackage = openWordPackage(bytes);
  resolveRevisions(wordPackage.body, choice);
  return comparableWordText(wordPackage);
};

export const checkWordMarkup = (
  marked: Uint8Array,
  before: Uint8Array,
  after: Uint8Array,
): boolean =>
  resolvedWordText(marked, 'ACCEPT') ===
    comparableWordText(openWordPackage(after)) &&
  resolvedWordText(marked, 'REJECT') ===
    comparableWordText(openWordPackage(before));
