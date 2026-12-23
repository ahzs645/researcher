import { type PortableResearchPaperManifest } from '@/local-db/research/manuscript/manuscriptPortableManifest';
import { RESEARCH_OBJECT_SPECS } from '@/local-db/research/researchObjectModel';

import { WorkspaceArchiveError } from './workspaceArchiveFormat';

// Which fields of a paper's ZIP are plain copies of a record's fields. The
// others, such as links between records, are worked out one by one.

export type PaperPart = 'sections' | 'figures' | 'references';

export const PAPER_PARTS: PaperPart[] = ['sections', 'figures', 'references'];

export const PAPER_PART_OBJECTS: Record<PaperPart, string> = {
  sections: 'manuscriptSection',
  figures: 'figure',
  references: 'reference',
};

export const COPIED_PART_FIELDS = {
  sections: [
    'name',
    'sectionType',
    'placement',
    'content',
    'status',
    'orderIndex',
    'level',
    'wordLimit',
    'wordCount',
    'includeInExport',
    'optionalGroup',
    'notes',
    'refKey',
  ],
  figures: [
    'name',
    'refKey',
    'sourceLabel',
    'caption',
    'assetKind',
    'placement',
    'imageSource',
    'imageUrl',
    'altText',
    'credit',
    'widthPercent',
    'orderIndex',
    'tableData',
    'equationLatex',
    'diagramSource',
    'dataLinks',
    'optionalGroup',
    'notes',
    'datasetId',
  ],
  references: [
    'name',
    'citationKey',
    'cslType',
    'authors',
    'year',
    'containerTitle',
    'volume',
    'issue',
    'pages',
    'doi',
    'url',
    'cslJson',
    'optionalGroup',
    'notes',
    'zoteroKey',
  ],
} as const satisfies {
  [Part in PaperPart]: ReadonlyArray<
    keyof PortableResearchPaperManifest[Part][number]
  >;
};

export const COPIED_METADATA_FIELDS = [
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
  'notes',
  'progress',
  'targetDate',
  'namedValues',
  'optionalGroups',
  'contributorDetails',
  'researchAssets',
] as const satisfies ReadonlyArray<
  keyof PortableResearchPaperManifest['metadata']
>;

export const COPIED_MATERIAL_FIELDS = [
  'coverLetter',
  'highlights',
  'competingInterests',
  'suggestedReviewers',
  'submissionExtras',
] as const satisfies ReadonlyArray<
  keyof PortableResearchPaperManifest['submissionMaterials']
>;

// The ZIP may come from a script. A value of the wrong type would be stored
// and only break the page that shows it, so it is refused while nothing is
// written. A choice this version does not offer counts as not given.
export const checkedFieldValue = (
  objectName: string,
  fieldName: string,
  value: unknown,
): unknown => {
  if (value === undefined || value === null || value === '') return undefined;
  const field = RESEARCH_OBJECT_SPECS.find(
    ({ nameSingular }) => nameSingular === objectName,
  )?.fields.find(({ name }) => name === fieldName);
  if (field?.type === 'SELECT') {
    return field.options?.some((option) => option.value === value)
      ? value
      : undefined;
  }
  const expectedType =
    field?.type === 'NUMBER'
      ? 'number'
      : field?.type === 'BOOLEAN'
        ? 'boolean'
        : 'string';
  if (typeof value !== expectedType) {
    throw new WorkspaceArchiveError(
      `“${fieldName}” in research-paper.json should be a ${expectedType === 'string' ? 'text' : expectedType}. Nothing was imported.`,
    );
  }
  return value;
};
