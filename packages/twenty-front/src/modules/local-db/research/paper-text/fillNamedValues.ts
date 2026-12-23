import { type ValueState } from '@/local-db/research/linked-data/namedValues';
import { toMathText } from '@/local-db/research/linked-data/valueFormat';
import { protectMarkdownMath } from '@/local-db/research/manuscript/manuscriptMathProtection';
import { manuscriptNoteAt } from '@/local-db/research/manuscript/manuscriptNotes';

// `{{name}}` stands for one of the paper's numbers. A backslash before it, or
// code around it, prints it as it is typed.
export const NAMED_VALUE_TOKEN_RE = /^\{\{[ \t]*([A-Za-z]\w*)[ \t]*\}\}/;

export const namedValueToken = (name: string): string => `{{${name}}}`;

export const namedValueTokenAt = (
  source: string,
  index: number,
): { name: string; source: string } | undefined => {
  if (!source.startsWith('{{', index)) return undefined;
  const match = NAMED_VALUE_TOKEN_RE.exec(source.slice(index, index + 120));
  return match === null ? undefined : { name: match[1], source: match[0] };
};

// What stands in the text for a number that has none. It says so, instead of
// printing the name as if it were meant.
export const missingValueText = (name: string): string => `[no value: ${name}]`;

// In a formula a pair of braces may be plain LaTeX, as in `x^{{n}}` or
// `\frac{{a}}{b}`. Only a name the paper has is filled in there.
const isLatexGroup = (math: string, index: number): boolean =>
  /(?:\\[A-Za-z]+|[\^_}\]])\s*$/.test(math.slice(0, index));

const fillMath = (
  math: string,
  fill: (name: string, isMath: boolean) => string,
  isKnown: (name: string) => boolean,
): string =>
  math.replace(
    /(\\?)\{\{[ \t]*([A-Za-z]\w*)[ \t]*\}\}/g,
    (token, escape: string, name: string, index: number) =>
      escape !== '' || (!isKnown(name) && isLatexGroup(math, index))
        ? token
        : // The braces keep `^{{n}}` one exponent whatever the number is.
          `{${fill(name, true)}}`,
  );

export const fillNamedValues = (
  markdown: string,
  states: ReadonlyMap<string, ValueState>,
  onUse?: (name: string) => void,
): string => {
  if (!markdown.includes('{{')) return markdown;
  const fill = (name: string, isMath: boolean): string => {
    onUse?.(name);
    const state = states.get(name);
    if (state === undefined || state.status === 'MISSING') {
      return isMath
        ? `\\text{${missingValueText(name).replaceAll('_', '\\_')}}`
        : missingValueText(name);
    }
    return isMath ? toMathText(state.text) : state.text;
  };
  return protectMarkdownMath(
    markdown,
    (math) => fillMath(math, fill, (name) => states.has(name)),
    (source, index) => {
      const note = manuscriptNoteAt(source, index);
      if (note !== undefined) {
        return { text: note.source, length: note.source.length };
      }
      const token = namedValueTokenAt(source, index);
      return token === undefined
        ? undefined
        : { text: fill(token.name, false), length: token.source.length };
    },
  );
};
