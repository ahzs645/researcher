import { stripManuscriptNotes } from '@/local-db/research/manuscript/manuscriptNotes';
import { type SectionLike } from '@/local-db/research/manuscript/manuscriptTypes';
import {
  type PaperTextContext,
  resolveSectionText,
} from '@/local-db/research/paper-text/resolvePaperText';

// A section's text as it goes to the journal, before references and citations
// are filled in. The one place the submission package asks for it.
//
// Pass `context` for a section as it is stored. The sections of a bundle, and
// those `resolvePaperText` gives, have their numbers and passages already.
export const printedSectionText = (
  { content, name }: Pick<SectionLike, 'content' | 'name'>,
  context?: PaperTextContext,
): string => {
  const text = content ?? '';
  return stripManuscriptNotes(
    context === undefined
      ? text
      : resolveSectionText(text, context, `Section "${name ?? 'Section'}"`)
          .text,
  );
};
