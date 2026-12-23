import { parseDataLinks, serializeDataLinks } from './chartLinkTypes';
import { parseNamedValues, serializeNamedValues } from './namedValueStore';

// Keeps numbers and links on the right chart when a figure gets another key or
// becomes a panel of a combined one.

export type FigurePlace = { figureKey: string; panel: number };

// The stored numbers with every fit read from where its series is now. Null
// when none of them moved.
export const moveFitValues = (
  stored: unknown,
  move: (place: FigurePlace) => FigurePlace | undefined,
): string | null => {
  if (typeof stored !== 'string') return null;
  let isMoved = false;
  const values = parseNamedValues(stored).map((value) => {
    if (value.source.kind !== 'FIT') return value;
    const { figureKey, panel } = value.source;
    const next = move({ figureKey, panel });
    if (next === undefined) return value;
    isMoved = true;
    return { ...value, source: { ...value.source, ...next } };
  });
  return isMoved ? serializeNamedValues(values) : null;
};

export const renameFitFigures =
  (replacements: ReadonlyMap<string, string>) =>
  ({ figureKey, panel }: FigurePlace): FigurePlace | undefined => {
    for (const [key, nextKey] of replacements) {
      if (key.trim().toLowerCase() === figureKey.trim().toLowerCase()) {
        return { figureKey: nextKey, panel };
      }
    }
    return undefined;
  };

// The links of several charts as those of the one figure they were put into.
export const combineDataLinks = (
  parts: { dataLinks?: string | null; panelCount: number }[],
): string => {
  let start = 0;
  return serializeDataLinks(
    parts.flatMap(({ dataLinks, panelCount }) => {
      const firstPanel = start;
      start += panelCount;
      return parseDataLinks(dataLinks).map((link) => ({
        ...link,
        panel: link.panel + firstPanel,
      }));
    }),
  );
};

export const combineFitFigures =
  (parts: { figureKey: string; panelCount: number }[], combinedKey: string) =>
  ({ figureKey, panel }: FigurePlace): FigurePlace | undefined => {
    let start = 0;
    for (const part of parts) {
      if (
        part.figureKey.trim().toLowerCase() === figureKey.trim().toLowerCase()
      ) {
        return { figureKey: combinedKey, panel: panel + start };
      }
      start += part.panelCount;
    }
    return undefined;
  };
