// Text that is still to be written. A paper must not leave with any of it.

const PLACEHOLDER_PATTERNS: RegExp[] = [
  // [TODO: …], [placeholder], [insert name], [???]
  /\[\s*(?:(?:to ?do|tbd|tbc|tba|placeholder|insert|fill in|x{3,})\b|\?{2,})[^\]]*\]/giu,
  // [Authors to be added], [DOI to be confirmed]
  /\[[^\]\n]*\bto (?:be (?:added|announced|completed|confirmed|decided|determined|filled in|provided|written)|come|follow)\b[^\]\n]*\]/giu,
  /\b(?:TODO|TBD|TBC|FIXME|X{3,})\b/gu,
  /\?{3,}/gu,
  /\blorem ipsum\b/giu,
  // A named value that nothing filled in.
  /\{\{[^{}\n]*\}\}/gu,
  /\[no value: [^\]\n]*\]/gu,
  /\b10\.x{3,}\/?\S*/giu,
];

export const findPlaceholders = (text: string | null | undefined): string[] => {
  const found: { start: number; end: number; text: string }[] = [];
  for (const pattern of PLACEHOLDER_PATTERNS) {
    for (const match of (text ?? '').matchAll(pattern)) {
      const start = match.index;
      const end = start + match[0].length;
      const isInside = found.some(
        (other) => start < other.end && end > other.start,
      );
      if (!isInside) found.push({ start, end, text: match[0] });
    }
  }
  return found
    .sort((first, second) => first.start - second.start)
    .map((placeholder) => placeholder.text);
};

export const statementPlaceholder = (heading: string): string =>
  `[TODO: write the “${heading}” statement]`;
