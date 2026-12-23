import { type SourceToken } from './sourceTokens';
import { type PrintedSpan } from './wordReviewTypes';

// Which source character each printed one came from. The printed text is the
// judge of what is markup: an alignment only counts when every printed
// character is explained.

const isSpace = (character: string): boolean => /\s/.test(character);

const isSameCharacter = (source: string, printed: string): boolean =>
  source === printed || (isSpace(source) && isSpace(printed));

type Choice = { token: number; printed: number; length: number };

const MAX_VISITS = 400_000;

const align = (
  tokens: SourceToken[],
  printed: string,
  isStrict: boolean,
): Choice[] | undefined => {
  // Depth first, the likeliest reading of each token first, never the same
  // place twice.
  const width = printed.length + 1;
  const seen = new Set<number>();
  const stack: Array<{ place: Choice; depth: number }> = [
    { place: { token: 0, printed: 0, length: 0 }, depth: 0 },
  ];
  const path: Choice[] = [];
  let visits = 0;

  while (stack.length > 0) {
    const { place, depth } = stack.pop() as { place: Choice; depth: number };
    path.length = depth;
    path.push(place);
    const token = place.token;
    const position = place.printed + place.length;
    if (token === tokens.length) {
      if (position === printed.length) return path;
      continue;
    }
    const state = token * width + position;
    if (seen.has(state)) continue;
    seen.add(state);
    visits += 1;
    if (visits > MAX_VISITS) return undefined;
    const current = tokens[token];
    const lengths: number[] = [];
    if (current.kind === 'MARKUP') lengths.push(0);
    else if (current.kind === 'CHARACTER') {
      const { text } = current;
      const isMatch =
        text.length === 1
          ? position < printed.length &&
            isSameCharacter(text, printed[position])
          : printed.startsWith(text, position);
      if (current.isOptional) lengths.push(0);
      if (isMatch) lengths.push(text.length);
    } else if (current.expected !== undefined && isStrict) {
      if (printed.startsWith(current.expected, position)) {
        lengths.push(current.expected.length);
      }
    } else if (current.live === 'NOTE') {
      lengths.push(0);
    } else {
      // The shortest reading is tried first, so it goes on the stack last.
      for (let length = printed.length - position; length >= 0; length -= 1) {
        lengths.push(length);
      }
    }
    for (const length of lengths) {
      stack.push({
        place: { token: token + 1, printed: position, length },
        depth: depth + 1,
      });
    }
  }
  return undefined;
};

const toSpans = (tokens: SourceToken[], path: Choice[]): PrintedSpan[] => {
  const spans: PrintedSpan[] = [];
  path.slice(1).forEach(({ printed, length }, index) => {
    const token = tokens[index];
    if (token.kind === 'MARKUP' || length === 0) return;
    const kind = token.kind === 'LIVE' ? token.live : 'TEXT';
    const last = spans[spans.length - 1];
    if (
      kind === 'TEXT' &&
      last?.kind === 'TEXT' &&
      last.sourceEnd === token.start &&
      last.printedEnd === printed &&
      length === token.end - token.start &&
      last.printedEnd - last.printedStart === last.sourceEnd - last.sourceStart
    ) {
      last.printedEnd += length;
      last.sourceEnd = token.end;
      return;
    }
    spans.push({
      kind,
      printedStart: printed,
      printedEnd: printed + length,
      sourceStart: token.start,
      sourceEnd: token.end,
    });
  });
  return spans;
};

export const alignPrintedText = (
  tokens: SourceToken[],
  printed: string,
): PrintedSpan[] | undefined => {
  const path = align(tokens, printed, true) ?? align(tokens, printed, false);
  return path === undefined ? undefined : toSpans(tokens, path);
};

// The words a block prints, when no printed copy exists to say: emphasis and
// links gone, live parts as one sign each.
export const guessPrintedText = (
  tokens: SourceToken[],
): { text: string; spans: PrintedSpan[] } => {
  let text = '';
  const spans: PrintedSpan[] = [];
  const isSignToken = (token: SourceToken | undefined): boolean =>
    token?.kind === 'CHARACTER' && token.isOptional && !isSpace(token.text);
  // Past the other signs of the same kind of mark, as in `**`.
  const touchesWord = (index: number, step: 1 | -1): boolean => {
    let at = index + step;
    while (isSignToken(tokens[at])) at += step;
    const token = tokens[at];
    return token?.kind === 'CHARACTER' && !token.isOptional;
  };
  tokens.forEach((token, index) => {
    if (token.kind === 'MARKUP') return;
    let printed: string;
    if (token.kind === 'LIVE') {
      printed = token.expected ?? (token.live === 'NOTE' ? '' : '\uFFFC');
    } else {
      // A sign that touches a word on one side only is emphasis or a link.
      printed =
        isSignToken(token) && (touchesWord(index, -1) || touchesWord(index, 1))
          ? ''
          : isSpace(token.text)
            ? ' '
            : token.text;
      if (printed === ' ' && text.endsWith(' ')) printed = '';
    }
    if (printed.length === 0) return;
    spans.push({
      kind: token.kind === 'LIVE' ? token.live : 'TEXT',
      printedStart: text.length,
      printedEnd: text.length + printed.length,
      sourceStart: token.start,
      sourceEnd: token.end,
    });
    text += printed;
  });
  return { text, spans };
};
