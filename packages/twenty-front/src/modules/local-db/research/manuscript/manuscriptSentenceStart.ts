// Whether what follows this text begins a sentence. Journals write “Fig. 5” in
// a sentence and “Figure 5” at the start of one.

const ABBREVIATION =
  /(?:^|[\s(])(?:e\.g|i\.e|cf|vs|al|approx|ca|resp|nos?|dr|prof|st|figs?|eqs?|sects?|tab|vol|pp?|refs?|incl|etc)\.$/i;
const INITIAL = /(?:^|[\s.(])\p{Lu}\.$/u;
const LIST_MARKER = /^\s*(?:[-*+]|\d+[.)]|#{1,6})\s+$/;

export const isAtSentenceStart = (textBefore: string): boolean => {
  const text = textBefore.replace(/[*_“"]+$/, '');
  const paragraph = text.split(/\n[ \t]*\n/).at(-1) ?? '';
  const sentence = paragraph.trimEnd();
  if (sentence.trim().length === 0) return true;
  if (LIST_MARKER.test(paragraph.slice(paragraph.lastIndexOf('\n') + 1))) {
    return true;
  }
  return (
    sentence.length < paragraph.length &&
    /[.!?][)\]”"’]*$/.test(sentence) &&
    !ABBREVIATION.test(sentence) &&
    !INITIAL.test(sentence)
  );
};
