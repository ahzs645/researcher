import { plainPieces } from './paperCommentThreads';

const countBefore = (text: string, words: string, end: number): number => {
  let count = 0;
  let at = text.indexOf(words);
  while (at >= 0 && at < end) {
    count += 1;
    at = text.indexOf(words, at + 1);
  }
  return count;
};

type TextPlace = { node: Text; start: number };

const readTexts = (
  root: HTMLElement,
): { text: string; places: TextPlace[] } => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const places: TextPlace[] = [];
  let text = '';
  while (walker.nextNode() !== null) {
    const node = walker.currentNode as Text;
    places.push({ node, start: text.length });
    text += node.data;
  }
  return { text, places };
};

// Selects the words of a comment on the page, the way the author would. False
// when they are not on it.
export const selectPassage = (
  root: HTMLElement,
  source: string,
  { start, end }: { start: number; end: number },
): boolean => {
  const pieces = plainPieces(source.slice(start, end));
  // The longest piece is the surest to be found.
  const best = [...pieces].sort(
    (first, second) => second.text.length - first.text.length,
  )[0];
  if (best === undefined) return false;
  const { text, places } = readTexts(root);
  // The same words can stand in the section more than once.
  let skip = countBefore(source, best.text, start + best.start);
  let at = text.indexOf(best.text);
  while (skip > 0) {
    const next = text.indexOf(best.text, at + 1);
    if (next < 0) break;
    at = next;
    skip -= 1;
  }
  if (at < 0) return false;
  const placeAt = (position: number): TextPlace | undefined =>
    places.findLast(({ start: from }) => from <= position);
  const first = placeAt(at);
  const last = placeAt(at + best.text.length - 1);
  if (first === undefined || last === undefined) return false;
  const range = document.createRange();
  range.setStart(first.node, at - first.start);
  range.setEnd(last.node, at + best.text.length - last.start);
  first.node.parentElement?.scrollIntoView({ block: 'center' });
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  return true;
};
