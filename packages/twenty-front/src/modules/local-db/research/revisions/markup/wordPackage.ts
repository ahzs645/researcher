import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

// A Word file opened up: its text, and what the text refers to by number.

export const WORD_NAMESPACE =
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const MATH_NAMESPACE =
  'http://schemas.openxmlformats.org/officeDocument/2006/math';
export const OFFICE_RELATIONSHIPS_NAMESPACE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELATIONSHIPS_NAMESPACE =
  'http://schemas.openxmlformats.org/package/2006/relationships';

const DOCUMENT_PATH = 'word/document.xml';
const RELATIONSHIPS_PATH = 'word/_rels/document.xml.rels';
const NUMBERING_PATH = 'word/numbering.xml';
const CONTENT_TYPES_PATH = '[Content_Types].xml';

export type WordPackage = {
  files: Record<string, Uint8Array>;
  document: Document;
  body: Element;
  relationships: Document;
  numbering: Document | null;
};

const parseXml = (bytes: Uint8Array): Document => {
  const parsed = new DOMParser().parseFromString(
    strFromU8(bytes),
    'application/xml',
  );
  if (parsed.getElementsByTagName('parsererror').length > 0) {
    throw new Error('A part of the Word file could not be read');
  }
  return parsed;
};

const writeXml = (document: Document): Uint8Array => {
  const xml = new XMLSerializer().serializeToString(document);
  return strToU8(
    xml.startsWith('<?xml')
      ? xml
      : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${xml}`,
  );
};

export const openWordPackage = (bytes: Uint8Array): WordPackage => {
  const files = unzipSync(bytes);
  const document = parseXml(files[DOCUMENT_PATH]);
  const body = document.getElementsByTagNameNS(WORD_NAMESPACE, 'body')[0];
  if (body === undefined) throw new Error('The Word file holds no text');
  return {
    files,
    document,
    body,
    relationships: parseXml(files[RELATIONSHIPS_PATH]),
    numbering:
      files[NUMBERING_PATH] === undefined
        ? null
        : parseXml(files[NUMBERING_PATH]),
  };
};

export const closeWordPackage = ({
  files,
  document,
  relationships,
  numbering,
}: WordPackage): Uint8Array =>
  zipSync({
    ...files,
    [DOCUMENT_PATH]: writeXml(document),
    [RELATIONSHIPS_PATH]: writeXml(relationships),
    ...(numbering === null ? {} : { [NUMBERING_PATH]: writeXml(numbering) }),
  });

export const wordChildren = (parent: Element, name?: string): Element[] =>
  Array.from(parent.children).filter(
    (child) =>
      name === undefined ||
      (child.localName === name && child.namespaceURI === WORD_NAMESPACE),
  );

export const wordChild = (parent: Element, name: string): Element | undefined =>
  wordChildren(parent, name)[0];

const fingerprint = (bytes: Uint8Array): string => {
  // FNV-1a. Only tells two pictures of one paper apart, with their length.
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return `${bytes.length}:${hash.toString(16)}`;
};

const relationshipElements = (wordPackage: WordPackage): Element[] =>
  Array.from(
    wordPackage.relationships.getElementsByTagNameNS(
      PACKAGE_RELATIONSHIPS_NAMESPACE,
      'Relationship',
    ),
  );

// What each relationship leads to, so the same picture under two numbers is
// still the same picture.
export const relationshipTargets = (
  wordPackage: WordPackage,
): Map<string, string> =>
  new Map(
    relationshipElements(wordPackage).map((element) => {
      const target = element.getAttribute('Target') ?? '';
      const bytes = wordPackage.files[`word/${target}`];
      return [
        element.getAttribute('Id') ?? '',
        element.getAttribute('TargetMode') === 'External' || bytes === undefined
          ? target
          : fingerprint(bytes),
      ];
    }),
  );

export const relationshipAttributes = (element: Element): Attr[] =>
  [element, ...Array.from(element.querySelectorAll('*'))].flatMap((node) =>
    Array.from(node.attributes).filter(
      ({ namespaceURI }) => namespaceURI === OFFICE_RELATIONSHIPS_NAMESPACE,
    ),
  );

// Brings the pictures and links of the old version along with its crossed-out
// text, under names of their own.
export const createRelationshipCarrier = (
  from: WordPackage,
  to: WordPackage,
): ((element: Element) => void) => {
  const fromTargets = relationshipTargets(from);
  const idByTarget = new Map(
    [...relationshipTargets(to)].map(([id, target]) => [target, id]),
  );
  const elementById = new Map(
    relationshipElements(from).map((element) => [
      element.getAttribute('Id') ?? '',
      element,
    ]),
  );
  const contentTypes = parseXml(to.files[CONTENT_TYPES_PATH]);
  const carriedTypes = parseXml(from.files[CONTENT_TYPES_PATH]);
  let count = 0;

  const carryContentType = (extension: string) => {
    const find = (document: Document) =>
      Array.from(document.documentElement.children).find(
        (child) =>
          child.localName === 'Default' &&
          child.getAttribute('Extension')?.toLowerCase() === extension,
      );
    const known = find(carriedTypes);
    if (known === undefined || find(contentTypes) !== undefined) return;
    contentTypes.documentElement.insertBefore(
      contentTypes.importNode(known, true),
      contentTypes.documentElement.firstChild,
    );
    to.files[CONTENT_TYPES_PATH] = writeXml(contentTypes);
  };

  const carry = (id: string): string => {
    const target = fromTargets.get(id) ?? '';
    const known = idByTarget.get(target);
    if (known !== undefined) return known;
    const source = elementById.get(id);
    if (source === undefined) return id;
    count += 1;
    const newId = `rIdBefore${count}`;
    const copy = to.relationships.importNode(source, true);
    copy.setAttribute('Id', newId);
    const path = source.getAttribute('Target') ?? '';
    const bytes: Uint8Array | undefined = from.files[`word/${path}`];
    if (
      source.getAttribute('TargetMode') !== 'External' &&
      bytes !== undefined
    ) {
      const extension = path.split('.').pop()?.toLowerCase() ?? '';
      const newPath = `media/before-${count}.${extension}`;
      to.files[`word/${newPath}`] = bytes;
      copy.setAttribute('Target', newPath);
      carryContentType(extension);
    }
    to.relationships.documentElement.appendChild(copy);
    idByTarget.set(target, newId);
    return newId;
  };

  return (element) => {
    for (const attribute of relationshipAttributes(element)) {
      attribute.value = carry(attribute.value);
    }
  };
};

const numberingElements = (numbering: Document, name: string): Element[] =>
  Array.from(numbering.getElementsByTagNameNS(WORD_NAMESPACE, name));

const wordAttribute = (element: Element, name: string): string =>
  element.getAttributeNS(WORD_NAMESPACE, name) ?? '';

export const listIdElements = (element: Element): Element[] =>
  Array.from(element.getElementsByTagNameNS(WORD_NAMESPACE, 'numId'));

export const listIdOf = (element: Element): string =>
  wordAttribute(element, 'val');

export const setListId = (element: Element, id: string): void =>
  element.setAttributeNS(WORD_NAMESPACE, 'w:val', id);

// Each list of a paper has a number of its own, which shifts when a list is
// added before it. `matched` says which list became which; any other list of
// the old version is added under a new number.
export const createListCarrier = (
  from: WordPackage,
  to: WordPackage,
  matched: Map<string, string>,
): ((element: Element) => void) => {
  const idByOld = new Map(matched);
  const carry = (id: string): string => {
    const known = idByOld.get(id);
    if (known !== undefined) return known;
    if (from.numbering === null || to.numbering === null) return id;
    const source = numberingElements(from.numbering, 'num').find(
      (element) => wordAttribute(element, 'numId') === id,
    );
    if (source === undefined) return id;
    const highest = (name: string, attribute: string, document: Document) =>
      Math.max(
        0,
        ...numberingElements(document, name).map((element) =>
          Number(wordAttribute(element, attribute)),
        ),
      );
    const abstractId = wordAttribute(
      numberingElements(from.numbering, 'abstractNumId').find(
        (element) => element.parentElement === source,
      ) ?? source,
      'val',
    );
    const abstract = numberingElements(from.numbering, 'abstractNum').find(
      (element) => wordAttribute(element, 'abstractNumId') === abstractId,
    );
    const newId = String(highest('num', 'numId', to.numbering) + 1);
    const newAbstractId = String(
      highest('abstractNum', 'abstractNumId', to.numbering) + 1,
    );
    const root = to.numbering.documentElement;
    if (abstract !== undefined) {
      const copy = to.numbering.importNode(abstract, true);
      copy.setAttributeNS(WORD_NAMESPACE, 'w:abstractNumId', newAbstractId);
      // Word wants every definition before the first list that uses one.
      root.insertBefore(
        copy,
        numberingElements(to.numbering, 'num')[0] ?? null,
      );
    }
    const copy = to.numbering.importNode(source, true);
    copy.setAttributeNS(WORD_NAMESPACE, 'w:numId', newId);
    const reference = wordChild(copy, 'abstractNumId');
    if (reference !== undefined && abstract !== undefined) {
      setListId(reference, newAbstractId);
    }
    root.appendChild(copy);
    idByOld.set(id, newId);
    return newId;
  };
  return (element) => {
    for (const listId of listIdElements(element)) {
      setListId(listId, carry(listIdOf(listId)));
    }
  };
};
