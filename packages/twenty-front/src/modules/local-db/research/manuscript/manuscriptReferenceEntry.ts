// Reads one typed entry of a reference list into the fields a citation style
// needs. Best effort: what it cannot tell apart it leaves out, and the caller
// keeps the entry as typed.

export type ReferenceEntryAuthor = { family: string; given?: string };

export type ReferenceEntryFields = {
  authors: ReferenceEntryAuthor[];
  title: string;
  year?: number;
  doi?: string;
  containerTitle?: string;
  volume?: string;
  issue?: string;
  pages?: string;
};

// Older DOIs hold brackets and semicolons: "10.1175/1520-0469(1998)055<0100:
// ABCDEF>2.0.CO;2". What closes the sentence around one is not part of it.
const DOI_RE =
  /10\.\d{4,9}\/(?:\([^\s()]*\)|<[^\s<>]*>|;(?=\S)|[^\s,;()<>"'])+/i;
// "2025", and the year of "2025a".
const YEAR_RE = /\b(?:19|20)\d{2}(?=[a-z]?\b)/;
const PAGE_RANGE = /\d+\s*[-–—]\s*\d+/g;
const WEB_ADDRESS = /https?:\/\/\S+|\b10\.\d{4,9}\/\S+/gi;
// "…, 1–9, 2015b.": the styles of Copernicus end with the year.
const FINAL_YEAR_RE = /\b((?:19|20)\d{2})[a-z]?\s*\.?\s*$/;

const INITIALS = /^\p{Lu}{1,3}$|\./u;
const NAME_END = /^(?:and|et|al\.?|&|with)$/i;

// What an entry says before its first year: its authors, and in some styles
// more.
export const beforeFirstYear = (raw: string): string =>
  raw.split(YEAR_RE)[0] ?? raw;

// The first author's family name from the head of an entry or citation:
// "Mendell, M. J.; …", "M. Mendell and …" and "Mendell MJ" → Mendell,
// "Garcia Lopez et al." → Garcia Lopez.
export const firstAuthorFamily = (raw: string): string => {
  const words = (beforeFirstYear(raw).split(/[,;(]/)[0] ?? '')
    .trim()
    .split(/\s+/);
  const family: string[] = [];
  for (const word of words) {
    if (NAME_END.test(word)) break;
    if (!INITIALS.test(word)) family.push(word);
    else if (family.length > 0) break;
  }
  return (family.length > 0 ? family : words)
    .join(' ')
    .replace(/[^\p{L}\s'’-]/gu, '')
    .trim();
};

// "1950–1962" are pages, and an address can hold any number.
const yearOf = (raw: string): number | undefined => {
  const text = raw.replace(WEB_ADDRESS, ' ');
  const year =
    /\(((?:19|20)\d{2})[a-z]?\b/.exec(text)?.[1] ??
    FINAL_YEAR_RE.exec(text)?.[1] ??
    YEAR_RE.exec(text.replace(PAGE_RANGE, ' '))?.[0];
  return year === undefined ? undefined : Number(year);
};

// "T. C.", "T.C.", "R. Y.-W.", "Yu. A."
const GIVEN_INITIALS = /^(?:-?\p{Lu}\p{Ll}?\.[\s-]*)+$/u;

// "Hart, T. C., Moss, T. L., and Hall, D." as people. Null unless the
// whole text is names and initials in turn, so a title never becomes a person.
const parseAuthorList = (text: string): ReferenceEntryAuthor[] | null => {
  const parts = text
    .replace(/[\s,;(]*$/, '')
    .replace(/[,;]?\s+(?:and|&)\s+/g, ', ')
    .split(/\s*[,;]\s*/)
    .filter((part) => part.length > 0);
  if (parts.length === 0 || parts.length % 2 !== 0) return null;
  const authors: ReferenceEntryAuthor[] = [];
  for (let index = 0; index < parts.length; index += 2) {
    const [family, given] = [parts[index], parts[index + 1]];
    if (!/^[\p{L}\s'’.-]+$/u.test(family) || GIVEN_INITIALS.test(family)) {
      return null;
    }
    if (!GIVEN_INITIALS.test(given)) return null;
    authors.push({ family, given: given.trim() });
  }
  return authors;
};

// Copernicus: "Authors: Title, Journal, 30, 101–110, https://…, 1999."
const YEAR_LAST =
  /^([^:]+):\s+(.+?),\s([^,]+),\s(\d[^,\s]*)(?:,\s([^,]+?))?(?:,\s(?:https?:|doi)[\s\S]*?)?,\s(?:19|20)\d{2}[a-z]?\.?\s*$/i;

// After the title in the other styles: "Aerosol Sci. Tech. 30(2), 101–110."
const JOURNAL_AFTER_TITLE =
  /^([^\d:]{3,120}?),?\s+(\d+)\s*(?:\(([^)]+)\))?,\s*([A-Za-z]?\d+(?:\s*[–-]\s*[A-Za-z]?\d+)?)(?=[.,\s]|$)/;

const isWebAddress = (value: string): boolean =>
  /^(?:https?:|doi)/i.test(value);

// The first sentence after the year, and the journal behind it.
const readAfterYear = (
  raw: string,
): Omit<ReferenceEntryFields, 'authors' | 'year' | 'doi'> => {
  const year = YEAR_RE.exec(raw);
  const afterYear =
    year === null
      ? ''
      : raw.slice(year.index + year[0].length).replace(/^[a-z]?[\s).,:;]+/, '');
  const candidate = afterYear.length > 0 ? afterYear : raw;
  const [sentence] = candidate.split(/(?<=[.?])\s/);
  if (sentence.trim().length < 8) return { title: raw };
  const journal = JOURNAL_AFTER_TITLE.exec(
    candidate.slice(sentence.length).trim(),
  );
  return {
    title: sentence.trim(),
    ...(journal === null || afterYear.length === 0
      ? {}
      : {
          title: sentence.trim().replace(/\.$/, ''),
          containerTitle: journal[1].trim(),
          volume: journal[2],
          ...(journal[3] !== undefined ? { issue: journal[3] } : {}),
          pages: journal[4],
        }),
  };
};

export const parseReferenceEntry = (typed: string): ReferenceEntryFields => {
  const raw = typed.replace(/\s+/g, ' ').trim();
  const year = yearOf(raw);
  const doi = DOI_RE.exec(raw)?.[0].replace(/\.+$/, '');
  const yearLast = YEAR_LAST.exec(raw);
  const people = parseAuthorList(
    yearLast === null ? beforeFirstYear(raw) : yearLast[1],
  );
  const family = firstAuthorFamily(raw);
  const pages = yearLast?.[5];
  return {
    authors: people ?? (family.length > 0 ? [{ family }] : []),
    ...(yearLast === null
      ? readAfterYear(raw)
      : {
          title: yearLast[2].trim(),
          containerTitle: yearLast[3].trim(),
          volume: yearLast[4],
          ...(pages !== undefined && !isWebAddress(pages) ? { pages } : {}),
        }),
    ...(year !== undefined ? { year } : {}),
    ...(doi !== undefined ? { doi } : {}),
  };
};
