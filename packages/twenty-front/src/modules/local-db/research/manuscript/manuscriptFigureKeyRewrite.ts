// Every way a paper's text points at a figure, table or equation:
// `[#key]` in prose, captions and tables, and `[[asset:key]]` where it stands.
const FIGURE_TOKEN_RE = /\[\[asset:([^\]\s]+)\]\]|\[#([^\]\s]+)\]/g;

// `[#fig:arpes]` finds the figure `arpes`, as it does when it is resolved.
const KIND_PREFIX_RE = /^(fig|figure|tab|table|scheme|box|eq|equation):/;

const normalizeKey = (key: string): string => key.trim().toLowerCase();

// The text fields that can hold such a token, by object. A field missing here
// keeps a broken reference after a rename.
export const FIGURE_KEY_TEXT_FIELDS: Record<string, readonly string[]> = {
  manuscript: [
    'coverLetter',
    'highlights',
    'competingInterests',
    'suggestedReviewers',
    'submissionExtras',
    'supplementTitle',
  ],
  manuscriptSection: ['content'],
  figure: ['caption', 'tableData', 'altText', 'credit', 'notes'],
  reviewerComment: ['replyText', 'changeText'],
};

// Rewrites all the keys at once, so two figures can swap keys. `otherKeys` are
// the keys of the paper's remaining figures: a token that names one of them
// exactly is left alone even when it also looks like a prefixed old key.
export const rewriteFigureKeys = (
  text: string,
  replacements: ReadonlyMap<string, string>,
  otherKeys: Iterable<string> = [],
): string => {
  const byKey = new Map(
    [...replacements].map(([key, nextKey]) => [normalizeKey(key), nextKey]),
  );
  const kept = new Set([...otherKeys].map(normalizeKey));

  return text.replace(
    FIGURE_TOKEN_RE,
    (token, placedKey: string | undefined, citedKey: string | undefined) => {
      const key = normalizeKey(placedKey ?? citedKey ?? '');
      const nextKey =
        byKey.get(key) ??
        (kept.has(key)
          ? undefined
          : byKey.get(key.replace(KIND_PREFIX_RE, '')));
      if (nextKey === undefined) return token;
      return placedKey === undefined ? `[#${nextKey}]` : `[[asset:${nextKey}]]`;
    },
  );
};

// The changed text fields of one record, or null when none of them changes.
export const rewriteFigureKeysInRecord = (
  objectName: string,
  record: Record<string, unknown>,
  replacements: ReadonlyMap<string, string>,
  otherKeys: Iterable<string> = [],
): Record<string, string> | null => {
  const changes: Record<string, string> = {};
  for (const field of FIGURE_KEY_TEXT_FIELDS[objectName] ?? []) {
    const value = record[field];
    if (typeof value !== 'string') continue;
    const nextValue = rewriteFigureKeys(value, replacements, otherKeys);
    if (nextValue !== value) changes[field] = nextValue;
  }
  return Object.keys(changes).length === 0 ? null : changes;
};
