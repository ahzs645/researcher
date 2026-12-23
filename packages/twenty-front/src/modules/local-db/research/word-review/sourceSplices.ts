import { type SourceSplice } from './wordReviewTypes';

const byPlace = (first: SourceSplice, second: SourceSplice): number =>
  first.start - second.start || first.end - second.end;

// The text with all of these in it. They never overlap here; two that add at
// the same place go in the order they were given.
export const applySplices = (
  source: string,
  splices: SourceSplice[],
): string => {
  let output = '';
  let cursor = 0;
  for (const { start, end, text } of [...splices].sort(byPlace)) {
    if (start < cursor) continue;
    output += source.slice(cursor, start) + text;
    cursor = end;
  }
  return output + source.slice(cursor);
};
