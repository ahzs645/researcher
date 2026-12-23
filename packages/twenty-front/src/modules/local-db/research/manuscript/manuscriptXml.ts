// Just enough XML for Word's own files, which are well formed: entities and
// balanced elements. Browser and test runner behave the same without a DOM.

const XML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
};

export const decodeXml = (value: string): string =>
  value
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) =>
      String.fromCodePoint(parseInt(code, 16)),
    )
    .replace(
      /&(amp|lt|gt|quot|apos);/g,
      (entity) => XML_ENTITIES[entity] ?? entity,
    );

export type XmlElement = { name: string; attributes: string; inner: string };

const XML_TAG = /<(\/?)([A-Za-z][\w.:-]*)((?:[^>"]|"[^"]*")*?)(\/?)>/g;

// Balanced scan for the close of `name`, mirroring `findMatchingTableEnd`.
export const findXmlElementEnd = (
  xml: string,
  name: string,
  from: number,
): { inner: string; end: number } => {
  const tag = new RegExp(
    `<${name}\\b(?:[^>"]|"[^"]*")*?(/?)>|</${name}\\s*>`,
    'g',
  );
  tag.lastIndex = from;
  let depth = 1;
  let match: RegExpExecArray | null;
  while ((match = tag.exec(xml)) !== null) {
    if (match[0].startsWith('</')) {
      depth -= 1;
      if (depth === 0) {
        return { inner: xml.slice(from, match.index), end: tag.lastIndex };
      }
    } else if (match[1] !== '/') {
      depth += 1;
    }
  }
  return { inner: xml.slice(from), end: xml.length };
};

export const xmlChildren = (xml: string): XmlElement[] => {
  const children: XmlElement[] = [];
  let cursor = 0;
  while (cursor < xml.length) {
    XML_TAG.lastIndex = cursor;
    const match = XML_TAG.exec(xml);
    if (match === null) break;
    const [, closing, name, attributes, selfClosing] = match;
    if (closing === '/') {
      cursor = XML_TAG.lastIndex;
      continue;
    }
    if (selfClosing === '/') {
      children.push({ name, attributes, inner: '' });
      cursor = XML_TAG.lastIndex;
      continue;
    }
    const closed = findXmlElementEnd(xml, name, XML_TAG.lastIndex);
    children.push({ name, attributes, inner: closed.inner });
    cursor = closed.end;
  }
  return children;
};
