import { type JournalStyle, type SectionLike } from './manuscriptTypes';

// Section numbers for the printed document: 1, 1.1, 1.1.1, and S1, S1.1 in a
// supplement. They are written as text rather than as a Word automatic list,
// so the numbers a supervisor sees are the ones the PDF has too.

const MAX_NUMBERED_DEPTH = 3;

export type HeadingNumbering = 'BODY' | 'SUPPLEMENT' | 'NONE';

const UNNUMBERED_HEADING =
  /^(abstract|keywords|key points|highlights|short summary|plain[- ]language summary|acknowledge?ments?|author'?s? contributions?|credit authorship.*|funding(?: (?:sources?|statement|information))?|financial support|competing interests?|conflicts? of interests?|declaration of .*interests?|(?:(?:code|data|sample|software)(?:,? (?:and|&) |, )?)+ availability|data availability statement|interactive computing environment|video supplement|team list|disclaimer|ethic(?:s|al) .*|special issue statement|review statement|references|supplementary (?:material|information)|appendi(?:x|ces)(?:\s+[A-Z0-9]+)?(?:[.:]\s*.*)?)$/i;

const NUMBERED_SECTION_TYPES = new Set([
  'BACKGROUND',
  'CONCLUSION',
  'DISCUSSION',
  'INTRODUCTION',
  'METHODS',
  'RESULTS',
]);

const UNNUMBERED_SECTION_TYPES = new Set([
  'ABSTRACT',
  'ACKNOWLEDGMENTS',
  'APPENDIX',
  'AUTHOR_CONTRIBUTIONS',
  'CONFLICTS',
  'DATA_AVAILABILITY',
  'ETHICS',
  'FUNDING',
  'KEYWORDS',
  'REFERENCES',
]);

export const isUnnumberedHeading = (heading: string): boolean =>
  UNNUMBERED_HEADING.test(heading.trim());

export const sectionNumberingFor = (
  section: Pick<SectionLike, 'placement' | 'sectionType'>,
  heading: string,
): HeadingNumbering => {
  if (isUnnumberedHeading(heading)) return 'NONE';
  if (section.placement === 'SUPPLEMENT') return 'SUPPLEMENT';
  const sectionType = section.sectionType ?? '';
  if (NUMBERED_SECTION_TYPES.has(sectionType)) return 'BODY';
  return section.placement === 'FRONT_MATTER' ||
    section.placement === 'BACK_MATTER' ||
    UNNUMBERED_SECTION_TYPES.has(sectionType)
    ? 'NONE'
    : 'BODY';
};

const FENCE = /^[ \t]{0,3}(?:`{3,}|~{3,})/;
const HEADING_LINE = /^(#{1,6})(\s+\S.*)$/;

const mapHeadingLines = (
  markdown: string,
  map: (hashes: string, rest: string) => string,
): string => {
  let isCode = false;
  return markdown
    .split('\n')
    .map((line) => {
      if (FENCE.test(line)) {
        isCode = !isCode;
        return line;
      }
      const match = isCode ? null : HEADING_LINE.exec(line);
      return match === null ? line : map(match[1], match[2]);
    })
    .join('\n');
};

// The headings an author types inside a section belong under it, whichever
// marker they start from: `## Sites` in Methods is a part of Methods, not a
// section beside it. The shallowest one lands one level below the section.
export const nestSectionHeadings = (
  markdown: string,
  sectionLevel: number,
): string => {
  let shallowest = Number.POSITIVE_INFINITY;
  mapHeadingLines(markdown, (hashes, rest) => {
    shallowest = Math.min(shallowest, hashes.length);
    return hashes + rest;
  });
  if (!Number.isFinite(shallowest)) return markdown;
  const shift = sectionLevel + 1 - shallowest;
  return shift === 0
    ? markdown
    : mapHeadingLines(
        markdown,
        (hashes, rest) =>
          '#'.repeat(Math.min(6, Math.max(1, hashes.length + shift))) + rest,
      );
};

export type HeadingNumberer = {
  // Block levels count the paper's title as 1, so a section is 2.
  heading: (
    text: string,
    level: number,
    numbering?: HeadingNumbering,
  ) => string;
  headingsIn: (markdown: string) => string;
};

const TYPED_NUMBER = /^(S?\d+(?:\.\d+)*)([.:)]?)\s+(\S.*)$/i;

export const createHeadingNumberer = (style: JournalStyle): HeadingNumberer => {
  const isEnabled = style.sectionNumbering === true;
  // Copernicus prints "3 Results"; the other profiles print "3. Results".
  const separator = /copernicus/i.test(
    `${style.profileKey ?? ''} ${style.name ?? ''}`,
  )
    ? ' '
    : '. ';
  let counters: number[] = [];
  let numberingMode: HeadingNumbering = 'BODY';
  // Everything below an unnumbered heading is unnumbered too.
  let unnumberedDepth: number | undefined;

  const heading: HeadingNumberer['heading'] = (text, level, numbering) => {
    if (!isEnabled || level < 2) return text;
    const depth = level - 1;
    if (unnumberedDepth !== undefined && depth <= unnumberedDepth) {
      unnumberedDepth = undefined;
    }
    if (numbering === 'NONE' || isUnnumberedHeading(text)) {
      unnumberedDepth = depth;
      return text;
    }
    if (unnumberedDepth !== undefined) return text;
    if (numbering !== undefined && numbering !== numberingMode) {
      numberingMode = numbering;
      counters = [];
    }
    // A subsection that skips a level counts as the next one down, so "2.0.1"
    // never appears.
    const effectiveDepth = Math.min(depth, counters.length + 1);
    if (effectiveDepth > MAX_NUMBERED_DEPTH) return text;
    counters = counters.slice(0, effectiveDepth);
    counters[effectiveDepth - 1] = (counters[effectiveDepth - 1] ?? 0) + 1;
    const number = `${numberingMode === 'SUPPLEMENT' ? 'S' : ''}${counters.join('.')}`;

    const typed = TYPED_NUMBER.exec(text);
    let title = text;
    if (typed !== null) {
      const [, typedNumber, punctuation, rest] = typed;
      if (typedNumber.toUpperCase() === number) title = rest;
      // The author numbered this one by hand; a second number would read as
      // "2.1 3.4 Sites".
      else if (
        typedNumber.includes('.') ||
        punctuation.length > 0 ||
        /^S/i.test(typedNumber)
      ) {
        return text;
      }
    }
    return `${number}${effectiveDepth === 1 ? separator : ' '}${title}`;
  };

  return {
    heading,
    headingsIn: (markdown) =>
      isEnabled
        ? mapHeadingLines(
            markdown,
            (hashes, rest) =>
              `${hashes} ${heading(rest.trim(), hashes.length)}`,
          )
        : markdown,
  };
};
