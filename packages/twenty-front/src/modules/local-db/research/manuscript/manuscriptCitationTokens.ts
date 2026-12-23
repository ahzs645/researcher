// The one parser for the `[@key]` citation token grammar of
// `docs/manuscript-format.md` §3 — plain, cluster, locator, prefix and
// suppressed-author forms, plus the literal contexts that must survive
// untouched (backslash escapes, inline code spans, fenced code blocks). It also
// reads Pandoc's narrative form, a bare `@key` that is part of the sentence and
// prints as "Gundel et al. (1984)".
//
// Both sides of the app consume it: the editor turns a token into an inline
// node, and the exporters rewrite a token into its formatted in-text citation.
// They used to parse the grammar separately and disagree about it, so this
// module holds no dependencies of its own and both import from here.

export type CitationClusterItem = {
  citationKey: string;
  locator: string;
  prefix: string;
  suffix: string;
  suppressAuthor: boolean;
  // Written as a bare `@key`: the authors are read as part of the sentence.
  isNarrative?: boolean;
};

// An `@` outside brackets is as likely a handle or an address, so it is only a
// citation where the paper has a reference with that key.
export type KnownCitationKeys = { has: (citationKey: string) => boolean };

// A cluster entry given as a bare string is a key with no locator/prefix.
export type CitationClusterInput = readonly (string | CitationClusterItem)[];

export const emptyCitationItem = (
  citationKey: string,
): CitationClusterItem => ({
  citationKey,
  locator: '',
  prefix: '',
  suffix: '',
  suppressAuthor: false,
});

export const toCitationClusterItems = (
  cluster: CitationClusterInput,
): CitationClusterItem[] =>
  cluster.map((entry) =>
    typeof entry === 'string' ? emptyCitationItem(entry) : entry,
  );

export const citationClusterItemKeys = (
  cluster: CitationClusterInput,
): string[] => toCitationClusterItems(cluster).map((item) => item.citationKey);

// Anchored at a `[`: the bracket may open with a prefix (`[see @key]`) or a
// suppression marker (`[-@key]`), so only the `@` is required inside.
export const CITATION_TOKEN = /^\[[^\]\r\n]*@[^\]\r\n]+\]/;

// `see -@key, p. 42` → prefix / suppression / key / locator. The key stops at
// whitespace, `,` and `;` so a locator can never be swallowed into it.
const CITATION_PART = /^(.*?)(-?)@([^\s,;]+)(?:,\s*(.*))?$/;

// Parse the body of one `[...]` token. Returns [] when any `;`-separated part
// is not a citation, so a bracket that merely contains an `@` stays literal.
export const parseCitationClusterToken = (
  token: string,
): CitationClusterItem[] => {
  const parts = token.slice(1, -1).split(';');
  const parsed = parts.map((rawPart): CitationClusterItem | undefined => {
    const match = CITATION_PART.exec(rawPart.trim());
    if (match === null) return undefined;
    return {
      citationKey: match[3],
      prefix: match[1].trim(),
      locator: (match[4] ?? '').trim(),
      suffix: '',
      suppressAuthor: match[2] === '-',
    };
  });
  return parsed.every((item): item is CitationClusterItem => item !== undefined)
    ? parsed
    : [];
};

// What a bare key can directly follow: `mail@example.org`, `\@key`, `-@key` and
// `site.org/@key` are something else.
const JOINED_BEFORE = /[\p{L}\p{N}_@./\\=&+-]$/u;
// Inside `\[@key]`. The editor marks the escape with an invisible separator.
const IN_ESCAPED_BRACKET = /[\\\u2063]\[[^\]\r\n]*$/;
const NARRATIVE_KEY = /^@([^\s,;()[\]{}<>"“”‘’'`|*$\\–—]+)/;

// The bare `@key` at this place, if the paper has a reference with that key.
export const narrativeCitationAt = (
  text: string,
  start: number,
  knownKeys: KnownCitationKeys,
): { end: number; item: CitationClusterItem } | undefined => {
  if (
    text[start] !== '@' ||
    JOINED_BEFORE.test(text.slice(Math.max(0, start - 2), start)) ||
    IN_ESCAPED_BRACKET.test(
      text.slice(text.lastIndexOf('\n', start) + 1, start),
    )
  ) {
    return undefined;
  }
  let citationKey = NARRATIVE_KEY.exec(text.slice(start))?.[1] ?? '';
  // A full stop ends the sentence, not the key, unless the key has one.
  while (
    citationKey.length > 0 &&
    !knownKeys.has(citationKey) &&
    !/[\p{L}\p{N}]$/u.test(citationKey)
  ) {
    citationKey = citationKey.slice(0, -1);
  }
  return citationKey.length === 0 || !knownKeys.has(citationKey)
    ? undefined
    : {
        end: start + 1 + citationKey.length,
        item: { ...emptyCitationItem(citationKey), isNarrative: true },
      };
};

// Notes, links, addresses, tags and maths, none of which hold a sentence.
const NOT_PROSE =
  /<!--[\s\S]*?-->|\[[^\]\n]*\]\([^)\n]*\)|(?:https?:\/\/|www\.)\S+|<[^>\n]+>|\$\$[\s\S]*?\$\$|\$(?=\S)[^$\n]*[^\s$]\$(?!\d)/gi;

const isMoney = (span: string): boolean =>
  /^\$\d[\d,.]*\s/.test(span) && !/[\\^_=]/.test(span);

const findNonProse = (markdown: string): { start: number; end: number }[] =>
  [...markdown.matchAll(NOT_PROSE)]
    .filter(([span]) => !isMoney(span))
    .map((match) => ({
      start: match.index,
      end: match.index + match[0].length,
    }));

export type CitationTokenMatch = {
  start: number;
  end: number;
  raw: string;
  items: CitationClusterItem[];
};

const FENCE_LINE = /^[ \t]{0,3}(`{3,}|~{3,})/;

const lineEnd = (markdown: string, index: number): number => {
  const next = markdown.indexOf('\n', index);
  return next === -1 ? markdown.length : next + 1;
};

// Backtick spans may wrap a line but not a blank line; without that bound a
// single stray backtick would silently swallow the rest of a section.
const inlineCodeSpanEnd = (markdown: string, start: number): number => {
  let delimiterEnd = start;
  while (markdown[delimiterEnd] === '`') delimiterEnd += 1;
  const delimiter = markdown.slice(start, delimiterEnd);
  const closing = markdown.indexOf(delimiter, delimiterEnd);
  if (closing === -1) return delimiterEnd;
  const span = markdown.slice(delimiterEnd, closing);
  if (/\n[ \t]*\n/.test(span)) return delimiterEnd;
  return closing + delimiter.length;
};

// Walk the Markdown once, skipping every context §3 declares literal, and
// report each real citation token with its source offsets. Bare keys are
// reported when the keys of the paper's references are given.
export const scanCitationTokens = (
  markdown: string,
  knownKeys?: KnownCitationKeys,
): CitationTokenMatch[] => {
  const matches: CitationTokenMatch[] = [];
  let nonProse: { start: number; end: number }[] | undefined;
  let index = 0;
  let openFence: string | undefined;

  while (index < markdown.length) {
    const isLineStart = index === 0 || markdown[index - 1] === '\n';
    if (isLineStart) {
      const line = markdown.slice(index, lineEnd(markdown, index));
      const fence = FENCE_LINE.exec(line)?.[1];
      if (openFence !== undefined) {
        // A fence closes only on the same character, at least as long.
        if (
          fence !== undefined &&
          fence[0] === openFence[0] &&
          fence.length >= openFence.length
        ) {
          openFence = undefined;
        }
        index += line.length;
        continue;
      }
      if (fence !== undefined) {
        openFence = fence;
        index += line.length;
        continue;
      }
    }

    const character = markdown[index];
    if (character === '\\') {
      // The backslash consumes the next character, so `\[@key]` never opens.
      index += 2;
      continue;
    }
    if (character === '`') {
      index = inlineCodeSpanEnd(markdown, index);
      continue;
    }
    if (character === '[') {
      const token = CITATION_TOKEN.exec(markdown.slice(index))?.[0];
      if (token !== undefined) {
        const items = parseCitationClusterToken(token);
        if (items.length > 0) {
          matches.push({
            start: index,
            end: index + token.length,
            raw: token,
            items,
          });
          index += token.length;
          continue;
        }
      }
    }
    if (character === '@' && knownKeys !== undefined) {
      const narrative = narrativeCitationAt(markdown, index, knownKeys);
      if (narrative !== undefined) {
        const start = index;
        nonProse ??= findNonProse(markdown);
        if (!nonProse.some((span) => span.start <= start && start < span.end)) {
          matches.push({
            start,
            end: narrative.end,
            raw: markdown.slice(start, narrative.end),
            items: [narrative.item],
          });
        }
        index = narrative.end;
        continue;
      }
    }
    index += 1;
  }

  return matches;
};

export const replaceCitationTokens = (
  markdown: string,
  replace: (items: CitationClusterItem[], raw: string) => string,
  knownKeys?: KnownCitationKeys,
): string => {
  const matches = scanCitationTokens(markdown, knownKeys);
  if (matches.length === 0) return markdown;
  let result = '';
  let cursor = 0;
  for (const match of matches) {
    result += markdown.slice(cursor, match.start);
    result += replace(match.items, match.raw);
    cursor = match.end;
  }
  return result + markdown.slice(cursor);
};

// Only a source on its own can be part of the sentence, and the form has no
// place for a page number or other words.
export const isNarrativeCluster = (cluster: CitationClusterInput): boolean => {
  const [item, ...others] = toCitationClusterItems(cluster);
  return (
    item?.isNarrative === true &&
    others.length === 0 &&
    !item.suppressAuthor &&
    [item.locator, item.prefix, item.suffix].every((part) => part.length === 0)
  );
};

// Render a cluster back to its canonical token form.
export const citationClusterToToken = (
  cluster: CitationClusterInput,
): string => {
  const items = toCitationClusterItems(cluster);
  if (isNarrativeCluster(items)) return `@${items[0].citationKey}`;
  return `[${items
    .map((item) => {
      const prefix = item.prefix.length > 0 ? `${item.prefix} ` : '';
      const locator = item.locator.length > 0 ? `, ${item.locator}` : '';
      const suffix = item.suffix.length > 0 ? ` ${item.suffix}` : '';
      return `${prefix}${item.suppressAuthor ? '-' : ''}@${item.citationKey}${locator}${suffix}`;
    })
    .join('; ')}]`;
};
