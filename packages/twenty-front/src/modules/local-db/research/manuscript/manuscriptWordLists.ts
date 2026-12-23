import { decodeXml } from './manuscriptXml';

// Word numbers its lists by reference: a paragraph names a list and a level,
// and numbering.xml says whether that level prints a bullet or a number.
export type WordListKind = 'BULLET' | 'NUMBER';
export type WordNumbering = Record<string, Record<string, WordListKind>>;

export type WordListReference = { listId: string; level: number };

export const parseWordNumbering = (numberingXml: string): WordNumbering => {
  const levelsByAbstractId: Record<string, Record<string, WordListKind>> = {};
  for (const [, id, body] of numberingXml.matchAll(
    /<w:abstractNum\b[^>]*w:abstractNumId="([^"]+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g,
  )) {
    levelsByAbstractId[id] = Object.fromEntries(
      [
        ...body.matchAll(
          /<w:lvl\b[^>]*w:ilvl="(\d)"[^>]*>([\s\S]*?)<\/w:lvl>/g,
        ),
      ].map(([, level, settings]) => {
        const format = /<w:numFmt\b[^>]*w:val="([^"]*)"/.exec(settings)?.[1];
        return [
          level,
          format === 'bullet' || format === 'none' ? 'BULLET' : 'NUMBER',
        ];
      }),
    );
  }
  return Object.fromEntries(
    [
      ...numberingXml.matchAll(
        /<w:num\b[^>]*w:numId="([^"]+)"[^>]*>([\s\S]*?)<\/w:num>/g,
      ),
    ].map(([, id, body]) => [
      id,
      levelsByAbstractId[
        /<w:abstractNumId\b[^>]*w:val="([^"]+)"/.exec(body)?.[1] ?? ''
      ] ?? {},
    ]),
  );
};

export const wordListReference = (
  propertiesXml: string,
): WordListReference | undefined => {
  const settings = /<w:numPr\b[^>]*>([\s\S]*?)<\/w:numPr>/.exec(
    propertiesXml,
  )?.[1];
  const listId = /<w:numId\b[^>]*w:val="([^"]+)"/.exec(settings ?? '')?.[1];
  // List 0 is Word's way of taking a paragraph out of its style's list.
  if (listId === undefined || listId === '0') return undefined;
  return {
    listId: decodeXml(listId),
    level: Number(/<w:ilvl\b[^>]*w:val="(\d)"/.exec(settings ?? '')?.[1] ?? 0),
  };
};

// Hands out `- ` and `3. ` in document order, indented under the item above.
export const createWordListMarkers = (numbering: WordNumbering) => {
  const counts = new Map<string, number>();
  let open: { listId: string; widths: number[] } | undefined;
  return {
    next: ({ listId, level }: WordListReference): string => {
      if (open?.listId !== listId) open = { listId, widths: [] };
      const depth = Math.min(level, open.widths.length);
      for (const key of [...counts.keys()]) {
        const [countedList, countedLevel] = key.split(' ');
        if (countedList === listId && Number(countedLevel) > level) {
          counts.delete(key);
        }
      }
      const key = `${listId} ${level}`;
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      const marker =
        numbering[listId]?.[String(level)] === 'NUMBER' ? `${count}. ` : '- ';
      const indent = open.widths
        .slice(0, depth)
        .reduce((total, width) => total + width, 0);
      open.widths = [...open.widths.slice(0, depth), marker.length];
      return `${' '.repeat(indent)}${marker}`;
    },
    // Any other paragraph ends the nesting; Word carries the numbers on.
    end: () => {
      open = undefined;
    },
  };
};
