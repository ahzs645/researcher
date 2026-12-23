import { isDefined } from 'twenty-shared/utils';

import {
  type ImportedFigureDraft,
  type ImportedSectionDraft,
} from './manuscriptDocImport';
import { extractCitationKeys } from './manuscriptCrossReference';
import { serializeManuscriptExportStyleOverrides } from './manuscriptExportStyleOverrides';
import { type PortableResearchPaperManifest } from './manuscriptPortableManifest';
import {
  referenceTypeFrom,
  type ReferenceDraft,
} from './manuscriptReferenceImport';
import { serializeManuscriptTitlePageExtraLines } from './manuscriptTitlePage';

const PORTABLE_ASSET_KINDS = [
  'FIGURE',
  'TABLE',
  'SCHEME',
  'BOX',
  'EQUATION',
] as const;

const portableAssetKind = (
  value: string,
): (typeof PORTABLE_ASSET_KINDS)[number] =>
  PORTABLE_ASSET_KINDS.find((candidate) => candidate === value) ?? 'FIGURE';

const IMAGE_SOURCES = [
  'UPLOAD',
  'URL',
  'DATASET',
  'GENERATED',
  'DIAGRAM',
  'NONE',
] as const;

// How the image came to be. Only where the ZIP does not say, or says there is
// none next to an image, is it worked out from what is there.
export const portableImageSource = (figure: {
  imageSource?: unknown;
  imageUrl?: unknown;
  diagramSource?: unknown;
}): (typeof IMAGE_SOURCES)[number] => {
  const stated = IMAGE_SOURCES.find((source) => source === figure.imageSource);
  if (stated !== undefined && stated !== 'NONE') return stated;
  if (isDefined(figure.diagramSource)) return 'DIAGRAM';
  return isDefined(figure.imageUrl) ? 'UPLOAD' : 'NONE';
};

export type PreparedPortableResearchPaperImport = {
  sections: ImportedSectionDraft[];
  references: ReferenceDraft[];
  linkedCount: number;
  figures: ImportedFigureDraft[];
  linkedAssetCount: number;
  tableCount: number;
  imageCount: number;
  portable: true;
};

export const preparePortableResearchPaperImport = (
  manifest: PortableResearchPaperManifest,
  sections: ImportedSectionDraft[],
): PreparedPortableResearchPaperImport => {
  const sectionOrderByKey = new Map(
    manifest.sections.map((section) => [section.key, section.orderIndex]),
  );
  const figures: ImportedFigureDraft[] = manifest.figures.map(
    (figure, index) => ({
      name: figure.name,
      assetKind: portableAssetKind(figure.assetKind),
      placement: figure.placement === 'SUPPLEMENT' ? 'SUPPLEMENT' : 'MAIN',
      refKey: figure.refKey,
      ...(figure.sourceLabel !== undefined
        ? { sourceLabel: figure.sourceLabel }
        : {}),
      caption: figure.caption,
      ...(figure.sectionKey !== undefined
        ? { sectionOrderIndex: sectionOrderByKey.get(figure.sectionKey) }
        : {}),
      ...(figure.tableData !== undefined
        ? { tableData: figure.tableData }
        : {}),
      ...(figure.equationLatex !== undefined
        ? { equationLatex: figure.equationLatex }
        : {}),
      ...(figure.diagramSource !== undefined
        ? { diagramSource: figure.diagramSource }
        : {}),
      imageSource: portableImageSource(figure),
      ...(figure.dataLinks !== undefined
        ? { dataLinks: figure.dataLinks }
        : {}),
      ...(figure.optionalGroup !== undefined
        ? { optionalGroup: figure.optionalGroup }
        : {}),
      ...(figure.notes !== undefined ? { notes: figure.notes } : {}),
      ...(figure.datasetId !== undefined
        ? { datasetId: figure.datasetId }
        : {}),
      ...(figure.imageUrl !== undefined ? { imageUrl: figure.imageUrl } : {}),
      ...(figure.altText !== undefined ? { altText: figure.altText } : {}),
      ...(figure.credit !== undefined ? { credit: figure.credit } : {}),
      ...(figure.widthPercent !== undefined
        ? { widthPercent: figure.widthPercent }
        : {}),
      orderIndex: figure.orderIndex ?? index,
    }),
  );

  return {
    sections,
    references: manifest.references.map(({ key: _key, ...reference }) => ({
      ...reference,
      cslType: referenceTypeFrom(reference.cslType),
    })),
    // Count in-text citations that actually resolve to a reference record —
    // reporting the reference count here read as "everything is linked" even
    // when the prose cited nothing.
    linkedCount: (() => {
      const citationKeys = new Set(
        manifest.references.map((reference) => reference.citationKey),
      );
      const cited = new Set<string>();
      for (const section of manifest.sections) {
        for (const key of extractCitationKeys(
          section.content ?? '',
          citationKeys,
        )) {
          if (citationKeys.has(key)) cited.add(key);
        }
      }
      return cited.size;
    })(),
    figures,
    linkedAssetCount: manifest.figures.filter(
      (figure) => figure.sectionKey !== undefined,
    ).length,
    tableCount: manifest.figures.filter(
      (figure) => figure.assetKind === 'TABLE',
    ).length,
    imageCount: manifest.figures.filter(
      (figure) => figure.assetKind !== 'TABLE',
    ).length,
    portable: true,
  };
};

export type PortableManuscriptRecordUpdate = {
  name: string;
  authorLine?: string;
  affiliations?: string;
  titlePageExtraLines?: string;
  correspondingAuthor?: string;
  manuscriptType?: string;
  status?: string;
  targetVenue?: string;
  doi?: string;
  supplementTitle?: string;
  supplementAuthorLine?: string;
  supplementAffiliations?: string;
  exportStyleOverrides?: string;
  coverLetter?: string;
  highlights?: string;
  competingInterests?: string;
  suggestedReviewers?: string;
  submissionExtras?: string;
  contributorDetails?: string;
  researchAssets?: string;
  notes?: string;
  progress?: number;
  targetDate?: string;
  namedValues?: string;
  optionalGroups?: string;
};

export const portableManuscriptRecordUpdate = (
  manifest: PortableResearchPaperManifest,
): PortableManuscriptRecordUpdate => {
  const { metadata, submissionMaterials } = manifest;
  return {
    name: metadata.title,
    ...(metadata.authorLine !== undefined
      ? { authorLine: metadata.authorLine }
      : {}),
    ...(metadata.affiliations !== undefined
      ? { affiliations: metadata.affiliations }
      : {}),
    ...(metadata.titlePageExtraLines !== undefined
      ? {
          titlePageExtraLines: serializeManuscriptTitlePageExtraLines(
            metadata.titlePageExtraLines,
          ),
        }
      : {}),
    ...(metadata.correspondingAuthor !== undefined
      ? { correspondingAuthor: metadata.correspondingAuthor }
      : {}),
    ...(metadata.manuscriptType !== undefined
      ? { manuscriptType: metadata.manuscriptType }
      : {}),
    ...(metadata.status !== undefined ? { status: metadata.status } : {}),
    ...(metadata.targetVenue !== undefined
      ? { targetVenue: metadata.targetVenue }
      : {}),
    ...(metadata.doi !== undefined ? { doi: metadata.doi } : {}),
    ...(metadata.supplementTitle !== undefined
      ? { supplementTitle: metadata.supplementTitle }
      : {}),
    ...(metadata.supplementAuthorLine !== undefined
      ? { supplementAuthorLine: metadata.supplementAuthorLine }
      : {}),
    ...(metadata.supplementAffiliations !== undefined
      ? { supplementAffiliations: metadata.supplementAffiliations }
      : {}),
    // A package with no style info (exported before a journal was picked)
    // must not wipe the target manuscript's saved overrides.
    ...(Object.keys(manifest.exportStyle).length > 0
      ? {
          exportStyleOverrides: serializeManuscriptExportStyleOverrides(
            manifest.exportStyle,
          ),
        }
      : {}),
    ...(isDefined(submissionMaterials.coverLetter)
      ? { coverLetter: submissionMaterials.coverLetter }
      : {}),
    ...(isDefined(submissionMaterials.highlights)
      ? { highlights: submissionMaterials.highlights }
      : {}),
    ...(isDefined(submissionMaterials.competingInterests)
      ? { competingInterests: submissionMaterials.competingInterests }
      : {}),
    ...(isDefined(submissionMaterials.suggestedReviewers)
      ? { suggestedReviewers: submissionMaterials.suggestedReviewers }
      : {}),
    ...(isDefined(submissionMaterials.submissionExtras)
      ? { submissionExtras: submissionMaterials.submissionExtras }
      : {}),
    ...(isDefined(metadata.contributorDetails)
      ? { contributorDetails: metadata.contributorDetails }
      : {}),
    ...(isDefined(metadata.researchAssets)
      ? { researchAssets: metadata.researchAssets }
      : {}),
    ...(isDefined(metadata.notes) ? { notes: metadata.notes } : {}),
    ...(isDefined(metadata.progress) ? { progress: metadata.progress } : {}),
    ...(isDefined(metadata.namedValues)
      ? { namedValues: metadata.namedValues }
      : {}),
    ...(isDefined(metadata.optionalGroups)
      ? { optionalGroups: metadata.optionalGroups }
      : {}),
    ...(isDefined(metadata.targetDate)
      ? { targetDate: metadata.targetDate }
      : {}),
  };
};
