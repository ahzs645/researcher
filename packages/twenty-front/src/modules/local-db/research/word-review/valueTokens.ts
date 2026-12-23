import { protectMarkdownMath } from '@/local-db/research/manuscript/manuscriptMathProtection';
import { manuscriptNoteAt } from '@/local-db/research/manuscript/manuscriptNotes';
import { namedValueTokenAt } from '@/local-db/research/paper-text/fillNamedValues';

// The paper's numbers in a text, `{{name}}`, read by the same rules that fill
// them in: not in code, not in a note, not after a backslash. Those inside a
// formula belong to the formula; see `findValueNamesInMath`.

export type ValueNameMatch = { name: string; start: number; end: number };

export const findValueNames = (source: string): ValueNameMatch[] => {
  if (!source.includes('{{')) return [];
  const matches: ValueNameMatch[] = [];
  protectMarkdownMath(
    source,
    (math) => math,
    (text, index) => {
      const note = manuscriptNoteAt(text, index);
      if (note !== undefined) {
        return { text: note.source, length: note.source.length };
      }
      const token = namedValueTokenAt(text, index);
      if (token === undefined) return undefined;
      const end = index + token.source.length;
      matches.push({ name: token.name, start: index, end });
      return { text: token.source, length: token.source.length };
    },
  );
  return matches;
};

export const findValueNamesInMath = (math: string): string[] => [
  ...new Set(
    [...math.matchAll(/(?<!\\)\{\{[ \t]*([A-Za-z]\w*)[ \t]*\}\}/g)].map(
      (match) => match[1],
    ),
  ),
];

export type ValueEdit = { name: string; printed: string; proposed: string };

// What the reviewer sees when a co-author typed over such a number. The number
// in the text stays what it is, whatever is decided.
export const describeValueEdit = ({
  name,
  printed,
  proposed,
}: ValueEdit): string =>
  proposed.trim().length === 0
    ? `The co-author removed “${printed}”, which is the paper’s number “${name}”. It stays in the text. Take it out there if it should go.`
    : `The co-author changed “${printed}” to “${proposed}”. This is the paper’s number “${name}”, so it stays in the text. If they are right, correct it under Data, and it changes everywhere it is used.`;

export const describeValueInEquation = (names: string[]): string =>
  `This equation holds the paper’s ${names.length === 1 ? 'number' : 'numbers'} ${names.map((name) => `“${name}”`).join(', ')}, so it is not written over. Change the number under Data, or the rest of the equation in the text.`;
