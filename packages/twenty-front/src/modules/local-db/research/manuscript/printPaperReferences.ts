import {
  paperTextContextOf,
  resolveSectionText,
} from '@/local-db/research/paper-text/resolvePaperText';

import {
  type ManuscriptBundle,
  manuscriptSectionsForExport,
  sectionHeadingLevel,
} from './manuscriptAssembly';
import { resolveCrossReferences } from './manuscriptCrossReference';
import {
  buildSectionReferences,
  resolveSectionReferences,
} from './manuscriptSectionReferences';

// A text that goes along with the paper, such as a reply to a reviewer, with
// `[#sec:methods]` and `[#fig:map]` as the paper prints them: “Sect. 2”,
// “Fig. 3”. What is not in the paper stays as it was written.
export const createReferencePrinter = ({
  sourceInput,
  style,
  numberedFigures,
}: Pick<ManuscriptBundle, 'sourceInput' | 'style' | 'numberedFigures'>): ((
  text: string,
) => string) => {
  const sectionReferences = buildSectionReferences(
    manuscriptSectionsForExport(sourceInput),
    style,
    sectionHeadingLevel,
  );
  return (text) =>
    resolveCrossReferences(
      resolveSectionReferences(text, sectionReferences).text,
      numberedFigures,
    ).text;
};

// Another text as the paper would print it: with its numbers, without what is
// switched off, and with its references.
export const createPaperTextPrinter = (
  bundle: Pick<
    ManuscriptBundle,
    'sourceInput' | 'style' | 'numberedFigures' | 'paperText'
  >,
): ((text: string) => string) => {
  const context = paperTextContextOf(
    bundle.sourceInput.manuscript,
    bundle.paperText,
  );
  const printReferences = createReferencePrinter(bundle);
  return (text) => printReferences(resolveSectionText(text, context).text);
};
