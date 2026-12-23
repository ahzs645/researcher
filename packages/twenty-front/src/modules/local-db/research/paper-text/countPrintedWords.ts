import { countWords } from '@/local-db/research/manuscript/manuscriptAssembly';

import { type PaperTextContext, resolveSectionText } from './resolvePaperText';

// The words of a section as it prints: a passage that is off is not counted.
export const countPrintedWords = (
  markdown: string,
  context: PaperTextContext,
): number => countWords(resolveSectionText(markdown, context).text);
