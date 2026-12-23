import { type FigureLike } from './manuscriptTypes';

// Several charts of the paper as one figure with panels (a), (b) and so on:
// the text around them, where the chart itself is made by GraphKit.

export type CombinedPart = {
  figure: FigureLike;
  // How many panels the figure brings. One, unless it is a grid already.
  panelCount: number;
};

const FIRST_LETTER = 'a'.charCodeAt(0);

export const panelLetter = (index: number): string =>
  String.fromCharCode(FIRST_LETTER + index);

const partsWithStart = (parts: CombinedPart[]) => {
  let start = 0;
  return parts.map((part) => {
    const placed = { ...part, start };
    start += part.panelCount;
    return placed;
  });
};

// "(a) First caption. (b) Second caption." The caption of a grid names its own
// panels, so only its letters move on.
export const combinedCaption = (parts: CombinedPart[]): string =>
  partsWithStart(parts)
    .map(({ figure, panelCount, start }) => {
      const caption = (figure.caption ?? figure.name ?? '').trim();
      return panelCount > 1
        ? caption.replace(/\(([a-z])\)/g, (named, letter: string) => {
            const index = letter.charCodeAt(0) - FIRST_LETTER;
            return index < panelCount
              ? `(${panelLetter(start + index)})`
              : named;
          })
        : `(${panelLetter(start)}) ${caption}`.trim();
    })
    .filter((caption) => caption.length > 0)
    .join(' ');

const normalizeKey = (key: string): string => key.trim().toLowerCase();

// A placement marker with the blank lines after it, or a citation with the
// panel letter that may follow it.
const TOKEN_RE =
  /\[\[asset:([^\]\s]+)\]\](\n*)|\[#([^\]\s]+)\](?:([a-z])(?![A-Za-z0-9]))?/g;
// `[#fig:arpes]` finds the figure `arpes`, as it does when it is resolved.
const KIND_PREFIX_RE = /^(fig|figure|tab|table|scheme|box|eq|equation):/;

// Points text at the combined figure. "[#first]" becomes "[#key]a", which
// prints as "Fig. 2a", and the first placement marker keeps the figure's place.
export const rewriteCombinedReferences = ({
  text,
  parts,
  combinedKey,
  otherKeys = [],
  isPlaced = false,
}: {
  text: string;
  parts: CombinedPart[];
  combinedKey: string;
  // Keys of the paper's remaining figures, which are never rewritten.
  otherKeys?: string[];
  // Set once a marker was kept in an earlier section.
  isPlaced?: boolean;
}): { text: string; isPlaced: boolean } => {
  const byKey = new Map(
    partsWithStart(parts).map((part) => [
      normalizeKey(part.figure.refKey?.trim() || part.figure.id),
      part,
    ]),
  );
  const kept = new Set(otherKeys.map(normalizeKey));
  let placed = isPlaced;

  const rewritten = text.replace(
    TOKEN_RE,
    (
      token,
      placedKey: string | undefined,
      space: string | undefined,
      citedKey: string | undefined,
      letter: string | undefined,
    ) => {
      const key = normalizeKey(placedKey ?? citedKey ?? '');
      const part =
        byKey.get(key) ??
        (kept.has(key)
          ? undefined
          : byKey.get(key.replace(KIND_PREFIX_RE, '')));
      if (part === undefined) return token;
      if (placedKey !== undefined) {
        if (placed) return '';
        placed = true;
        return `[[asset:${combinedKey}]]${space ?? ''}`;
      }
      const { panelCount, start } = part;
      if (panelCount === 1) {
        return `[#${combinedKey}]${panelLetter(start)}${letter ?? ''}`;
      }
      return letter === undefined
        ? `[#${combinedKey}]`
        : `[#${combinedKey}]${panelLetter(start + letter.charCodeAt(0) - FIRST_LETTER)}`;
    },
  );
  return { text: rewritten, isPlaced: placed };
};
