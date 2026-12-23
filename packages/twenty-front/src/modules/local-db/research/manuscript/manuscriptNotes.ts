import { protectMarkdownMath } from './manuscriptMathProtection';

// A note to oneself or a co-author: `<!-- check this number -->`. The editor
// shows it as a chip; nothing that leaves the workspace as a paper prints it.
export type ManuscriptNoteMatch = { source: string; text: string };

export const manuscriptNoteAt = (
  source: string,
  index: number,
): ManuscriptNoteMatch | undefined => {
  if (!source.startsWith('<!--', index)) return undefined;
  const end = source.indexOf('-->', index + 4);
  if (end < 0) return undefined;
  return {
    source: source.slice(index, end + 3),
    text: source.slice(index + 4, end),
  };
};

export const manuscriptNoteToMarkdown = (text: string): string =>
  // The two characters that would end the note early.
  `<!--${text.replaceAll('-->', '-- >')}-->`;

export const stripManuscriptNotes = (markdown: string): string => {
  if (!markdown.includes('<!--')) return markdown;
  return protectMarkdownMath(
    markdown,
    (math) => math,
    (source, index) => {
      const note = manuscriptNoteAt(source, index);
      if (note === undefined) return undefined;
      const after = index + note.source.length;
      // One of the two spaces around a note mid-sentence goes with it.
      const joins =
        source[after] === ' ' && (index === 0 || /\s/.test(source[index - 1]));
      return { text: '', length: note.source.length + (joins ? 1 : 0) };
    },
  );
};
