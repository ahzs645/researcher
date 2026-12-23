// Inserted and deleted text on its way to a marked-up PDF. A caption, a cell
// and a paragraph all reach the exporter as strings, so a change travels
// inside them between characters nobody types, as raised text and maths do.

export type RevisionKind = 'ADDED' | 'REMOVED';

const ADDED_START = '\uE100';
const REMOVED_START = '\uE101';
const REVISION_END = '\uE102';
const REVISION_RUN = /([\uE100\uE101])([^\uE102]*)\uE102/g;

export const markRevision = (text: string, kind: RevisionKind): string =>
  text.length === 0
    ? ''
    : `${kind === 'ADDED' ? ADDED_START : REMOVED_START}${text}${REVISION_END}`;

export const hasRevisionMarks = (text: string): boolean =>
  /[\uE100-\uE102]/.test(text);

export const revisionSegments = (
  text: string,
): { kind: RevisionKind | null; text: string }[] => {
  const segments: { kind: RevisionKind | null; text: string }[] = [];
  let cursor = 0;
  for (const match of text.matchAll(REVISION_RUN)) {
    if (match.index > cursor) {
      segments.push({ kind: null, text: text.slice(cursor, match.index) });
    }
    segments.push({
      kind: match[1] === ADDED_START ? 'ADDED' : 'REMOVED',
      text: match[2],
    });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) {
    segments.push({ kind: null, text: text.slice(cursor) });
  }
  return segments;
};
