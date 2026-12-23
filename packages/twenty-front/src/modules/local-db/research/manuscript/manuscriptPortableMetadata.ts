import { type PortableManuscriptMetadata } from './manuscriptPortableManifest';
import { parseManuscriptTitlePageExtraLines } from './manuscriptTitlePage';

const COPIED_FIELDS = [
  'manuscriptType',
  'status',
  'targetVenue',
  'doi',
  'authorLine',
  'affiliations',
  'correspondingAuthor',
  'supplementTitle',
  'supplementAuthorLine',
  'supplementAffiliations',
  'namedValues',
  'optionalGroups',
  'contributorDetails',
  'researchAssets',
] as const;

type ManuscriptFields = {
  name?: string | null;
  titlePageExtraLines?: string | null;
} & Partial<Record<(typeof COPIED_FIELDS)[number], string | null>>;

export const buildPortableManuscriptMetadata = (
  manuscript: ManuscriptFields,
): PortableManuscriptMetadata => {
  const titlePageExtraLines = parseManuscriptTitlePageExtraLines(
    manuscript.titlePageExtraLines,
  );

  return {
    title: manuscript.name ?? 'Untitled manuscript',
    ...Object.fromEntries(
      COPIED_FIELDS.flatMap((field) => {
        const value = manuscript[field];
        return value === null || value === undefined || value === ''
          ? []
          : [[field, value]];
      }),
    ),
    ...(titlePageExtraLines.length > 0 ? { titlePageExtraLines } : {}),
  };
};
