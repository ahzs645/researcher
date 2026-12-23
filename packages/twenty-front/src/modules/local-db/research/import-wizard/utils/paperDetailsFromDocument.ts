import { isDefined } from 'twenty-shared/utils';

import { type ImportedDocument } from '@/local-db/research/manuscript/manuscriptDocImport';
import { type PaperDetails } from '@/local-db/research/manuscript/manuscriptPaperDetails';
import { portableManuscriptRecordUpdate } from '@/local-db/research/manuscript/manuscriptPortableImport';
import { serializeManuscriptTitlePageExtraLines } from '@/local-db/research/manuscript/manuscriptTitlePage';

// What a file says about the paper itself, apart from its text and figures.
export const paperDetailsFromDocument = (
  document: ImportedDocument,
): PaperDetails => ({
  ...(isDefined(document.title) ? { name: document.title } : {}),
  ...(isDefined(document.authorLine)
    ? { authorLine: document.authorLine }
    : {}),
  ...(isDefined(document.affiliations)
    ? { affiliations: document.affiliations }
    : {}),
  ...(isDefined(document.correspondingAuthor)
    ? { correspondingAuthor: document.correspondingAuthor }
    : {}),
  ...(isDefined(document.titlePageExtraLines)
    ? {
        titlePageExtraLines: serializeManuscriptTitlePageExtraLines(
          document.titlePageExtraLines,
        ),
      }
    : {}),
  ...(document.portablePackage === undefined
    ? {}
    : portableManuscriptRecordUpdate(document.portablePackage)),
});
