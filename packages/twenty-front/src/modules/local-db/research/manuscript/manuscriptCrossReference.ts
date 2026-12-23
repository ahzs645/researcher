import {
  type KnownCitationKeys,
  scanCitationTokens,
} from './manuscriptCitationTokens';
import {
  asAssetKind,
  buildAssetLookup,
  resolveAssetKey,
} from './manuscriptNumbering';
import { isAtSentenceStart } from './manuscriptSentenceStart';
import { type NumberedFigure } from './manuscriptTypes';

// Cross-references and citation extraction over a section's Markdown.
//
// Authoring syntax (Pandoc-friendly):
//   [#fig:arpes]   → renders as "Figure 1" (per the journal's crossRefFormat)
//   [@smith2020]   → a citation; the key is collected for the bibliography
//
// Pure: resolution takes the numbered-asset lookup and returns rewritten text
// plus any keys that didn't resolve, so the UI can flag dangling references.

// The key charset matches the editor's tokenizer (manuscriptEditorContent):
// anything but whitespace or a closing bracket. A stricter pattern here made
// a refKey with a dot a live chip in the editor but literal text in exports.
const CROSS_REF_PATTERN = /\[#([^\]\s]+)\]/g;

export type CrossReferenceResult = {
  text: string;
  unresolvedKeys: string[];
};

// ── Cross-reference anchors ────────────────────────────────────────────────
// Resolving [#fig:x] to "Figure 3" is all Word and PDF need, but an HTML
// export can make that text jump to the figure. Exporters opt in, and the
// resolved label then carries the asset it resolved to inside control
// characters that cannot occur in prose.
const CROSS_REF_ANCHOR_OPEN = '\u0005';
const CROSS_REF_ANCHOR_SPLIT = '\u0011';
const CROSS_REF_ANCHOR_CLOSE = '\u0003';

export const CROSS_REF_ANCHOR_PATTERN =
  /\u0005([^\u0005\u0011\u0003]*)\u0011([^\u0003]*)\u0003/g;

export const stripCrossReferenceAnchors = (value: string): string =>
  value.replace(CROSS_REF_ANCHOR_PATTERN, (_match, _key, label: string) =>
    String(label),
  );

// “Eq. [#a]” and “Eqs. [#a] and [#b]”: the author wrote the word already.
const EQUATION_WORD_BEFORE =
  /\b(?:eqs?|eqns?|equations?)\b\.?(?:\s*\[#[^\]\s]+\](?:\s*(?:,|and|or|to|&|–|-))*)*\s*$/i;

const referenceLabel = (asset: NumberedFigure, textBefore: string): string => {
  if (
    asAssetKind(asset.assetKind) === 'EQUATION' &&
    EQUATION_WORD_BEFORE.test(textBefore)
  ) {
    return asset.label;
  }
  return asset.sentenceStartLabel !== undefined && isAtSentenceStart(textBefore)
    ? asset.sentenceStartLabel
    : asset.crossRefLabel;
};

// Replace every [#key] token with the target asset's cross-ref label. Unknown
// keys are left visible (so the gap is obvious) and reported.
export const resolveCrossReferences = (
  markdown: string,
  numbered: NumberedFigure[],
  withAnchors = false,
): CrossReferenceResult => {
  const lookup = buildAssetLookup(numbered);
  const unresolved = new Set<string>();

  const text = markdown.replace(CROSS_REF_PATTERN, (...match) => {
    const [, rawKey, offset] = match as unknown as [string, string, number];
    const asset = resolveAssetKey(rawKey, lookup);
    if (asset === undefined) {
      // Left over from resolveSectionReferences, which has reported it.
      if (!/^sec:/i.test(rawKey)) unresolved.add(rawKey);
      return `[#${rawKey}]`;
    }
    const label = referenceLabel(asset, markdown.slice(0, offset));
    if (!withAnchors) return label;
    // The anchor names the asset the key resolved to, not the key the author
    // typed, so aliases and prefixed forms land on the same element.
    const target = asset.refKey ?? asset.id;
    return `${CROSS_REF_ANCHOR_OPEN}${target}${CROSS_REF_ANCHOR_SPLIT}${label}${CROSS_REF_ANCHOR_CLOSE}`;
  });

  return { text, unresolvedKeys: [...unresolved] };
};

// Pull every cited key from a body of Markdown, in first-appearance order
// (numeric citation styles number references by order of first use).
// Keys come from the shared token scanner, so the bibliography holds exactly
// the sources that render: an `@` in code or behind a backslash is not a
// citation and must not number a reference. Nor is one in prose, unless it
// names one of the paper's references.
export const extractCitationKeys = (
  markdown: string,
  knownKeys?: KnownCitationKeys,
): string[] => {
  const keys = new Set<string>();
  for (const match of scanCitationTokens(markdown, knownKeys)) {
    for (const item of match.items) keys.add(item.citationKey);
  }
  return [...keys];
};
