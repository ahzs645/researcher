import {
  parseManuscriptAffiliations,
  parseManuscriptAuthors,
} from './manuscriptContributors';
import { allocatePortableFigureAssets } from './manuscriptPortableAssetPaths';
import { type ManuscriptCitationProvenance } from './manuscriptCitationProvenance';
import {
  type PortableLinkedRecords,
  type PortablePaperIdentity,
  type PortablePaperRecords,
  withPortablePaperRecords,
} from './manuscriptPortableIdentity';
import { type SubmissionMaterials } from './manuscriptSubmission';
import {
  type FigureLike,
  type JournalStyle,
  type ReferenceLike,
  type SectionLike,
} from './manuscriptTypes';

export const PORTABLE_MANUSCRIPT_FORMAT = 'researcher-manuscript' as const;
export const PORTABLE_MANUSCRIPT_VERSION = 1 as const;
export const PORTABLE_MANUSCRIPT_FILENAME = 'research-paper.json';

export type PortableManuscriptMetadata = {
  title: string;
  manuscriptType?: string;
  status?: string;
  targetVenue?: string;
  doi?: string;
  authorLine?: string;
  affiliations?: string;
  titlePageExtraLines?: string[];
  correspondingAuthor?: string;
  supplementTitle?: string;
  supplementAuthorLine?: string;
  supplementAffiliations?: string;
  notes?: string;
  progress?: number;
  targetDate?: string;
  exportStyleOverrides?: string;
};

export type PortableManuscriptSource = {
  manuscript: PortableManuscriptMetadata;
  sections: SectionLike[];
  figures: FigureLike[];
  references: ReferenceLike[];
  // Known where the paper is kept in this browser. With them the ZIP also
  // says which records it holds.
  records?: PortablePaperRecords;
};

export type PortableResearchPaperManifest = {
  format: typeof PORTABLE_MANUSCRIPT_FORMAT;
  schemaVersion: typeof PORTABLE_MANUSCRIPT_VERSION;
  exportedAt: string;
  metadata: PortableManuscriptMetadata;
  contributors: {
    affiliations: Array<{ key: string; name: string; order: number }>;
    authors: Array<{
      key: string;
      name: string;
      affiliationKeys: string[];
      corresponding: boolean;
      order: number;
    }>;
  };
  sections: Array<{
    key: string;
    name: string;
    sectionType: string;
    placement: string;
    content: string;
    status: string;
    orderIndex: number;
    level?: number;
    wordLimit?: number;
    wordCount: number;
    includeInExport: boolean;
    notes?: string;
  }>;
  figures: Array<{
    key: string;
    name: string;
    refKey: string;
    sourceLabel?: string;
    caption: string;
    assetKind: string;
    placement: string;
    imageSource: string;
    imageUrl?: string;
    imagePath?: string;
    altText?: string;
    credit?: string;
    widthPercent?: number;
    orderIndex: number;
    sectionKey?: string;
    tableData?: string;
    equationLatex?: string;
    diagramSource?: string;
    notes?: string;
    datasetId?: string;
  }>;
  references: Array<{
    key: string;
    name: string;
    citationKey: string;
    cslType: string;
    authors?: string;
    year?: number;
    containerTitle?: string;
    volume?: string;
    issue?: string;
    pages?: string;
    doi?: string;
    url?: string;
    cslJson?: string;
    notes?: string;
    zoteroKey?: string;
  }>;
  exportStyle: JournalStyle;
  citationProvenance?: ManuscriptCitationProvenance;
  submissionMaterials: SubmissionMaterials;
  identity?: PortablePaperIdentity;
  linkedRecords?: PortableLinkedRecords;
};

export const buildPortableResearchPaperManifest = (
  source: PortableManuscriptSource,
  exportStyle: JournalStyle,
  submissionMaterials: SubmissionMaterials,
  citationProvenance?: ManuscriptCitationProvenance,
): PortableResearchPaperManifest => {
  const affiliations = parseManuscriptAffiliations(
    source.manuscript.affiliations,
  );
  const authors = parseManuscriptAuthors(
    source.manuscript.authorLine,
    affiliations,
  );
  // Asset paths are allocated once, for the whole figure list, so the manifest
  // and the ZIP writer cannot disagree about where an image lives.
  const figureAssets = allocatePortableFigureAssets(source.figures);
  const sectionKeyById = new Map(
    source.sections.map((section, index) => [
      section.id,
      `section-${index + 1}`,
    ]),
  );

  const manifest: PortableResearchPaperManifest = {
    format: PORTABLE_MANUSCRIPT_FORMAT,
    schemaVersion: PORTABLE_MANUSCRIPT_VERSION,
    exportedAt: new Date().toISOString(),
    metadata: source.manuscript,
    contributors: {
      affiliations: affiliations.map((affiliation, index) => ({
        key: affiliation.id,
        name: affiliation.name,
        order: index,
      })),
      authors: authors.map((author, index) => ({
        key: author.id,
        name: author.name,
        affiliationKeys: author.affiliationIds,
        corresponding: author.isCorresponding,
        order: index,
      })),
    },
    sections: source.sections.map((section, index) => ({
      key: sectionKeyById.get(section.id) ?? `section-${index + 1}`,
      name: section.name ?? section.sectionType ?? 'Section',
      sectionType: section.sectionType ?? 'OTHER',
      placement: section.placement ?? 'MAIN',
      content: section.content ?? '',
      status: section.status ?? 'DRAFTING',
      orderIndex: section.orderIndex ?? index,
      level: section.level ?? 1,
      ...(section.wordLimit !== null && section.wordLimit !== undefined
        ? { wordLimit: section.wordLimit }
        : {}),
      wordCount: section.wordCount ?? 0,
      includeInExport: section.includeInExport !== false,
    })),
    figures: source.figures.map((figure, index) => {
      const { refKey, path: imagePath } = figureAssets[index];
      return {
        key: `figure-${index + 1}`,
        name: figure.name ?? `Figure ${index + 1}`,
        refKey,
        ...(figure.sourceLabel !== null && figure.sourceLabel !== undefined
          ? { sourceLabel: figure.sourceLabel }
          : {}),
        caption: figure.caption ?? '',
        assetKind: figure.assetKind ?? 'FIGURE',
        placement: figure.placement ?? 'MAIN',
        imageSource: figure.imageSource ?? 'NONE',
        ...(imagePath !== null
          ? { imagePath }
          : figure.imageUrl !== null && figure.imageUrl !== undefined
            ? { imageUrl: figure.imageUrl }
            : {}),
        ...(figure.altText !== null && figure.altText !== undefined
          ? { altText: figure.altText }
          : {}),
        ...(figure.credit !== null && figure.credit !== undefined
          ? { credit: figure.credit }
          : {}),
        ...(figure.widthPercent !== null && figure.widthPercent !== undefined
          ? { widthPercent: figure.widthPercent }
          : {}),
        orderIndex: figure.orderIndex ?? index,
        ...(figure.sectionId !== null && figure.sectionId !== undefined
          ? { sectionKey: sectionKeyById.get(figure.sectionId) }
          : {}),
        ...(figure.tableData !== null && figure.tableData !== undefined
          ? { tableData: figure.tableData }
          : {}),
        ...(figure.equationLatex !== null && figure.equationLatex !== undefined
          ? { equationLatex: figure.equationLatex }
          : {}),
        ...(figure.diagramSource !== null && figure.diagramSource !== undefined
          ? { diagramSource: figure.diagramSource }
          : {}),
      };
    }),
    references: source.references.map((reference, index) => ({
      key: `reference-${index + 1}`,
      name: reference.name ?? 'Untitled reference',
      citationKey: reference.citationKey ?? reference.id,
      cslType: reference.cslType ?? 'OTHER',
      ...(reference.authors !== null && reference.authors !== undefined
        ? { authors: reference.authors }
        : {}),
      ...(reference.year !== null && reference.year !== undefined
        ? { year: reference.year }
        : {}),
      ...(reference.containerTitle !== null &&
      reference.containerTitle !== undefined
        ? { containerTitle: reference.containerTitle }
        : {}),
      ...(reference.volume !== null && reference.volume !== undefined
        ? { volume: reference.volume }
        : {}),
      ...(reference.issue !== null && reference.issue !== undefined
        ? { issue: reference.issue }
        : {}),
      ...(reference.pages !== null && reference.pages !== undefined
        ? { pages: reference.pages }
        : {}),
      ...(reference.doi !== null && reference.doi !== undefined
        ? { doi: reference.doi }
        : {}),
      ...(reference.url !== null && reference.url !== undefined
        ? { url: reference.url }
        : {}),
      ...(reference.cslJson !== null && reference.cslJson !== undefined
        ? { cslJson: reference.cslJson }
        : {}),
      ...(reference.notes !== null && reference.notes !== undefined
        ? { notes: reference.notes }
        : {}),
    })),
    exportStyle,
    ...(citationProvenance === undefined ? {} : { citationProvenance }),
    submissionMaterials,
  };
  return source.records === undefined
    ? manifest
    : withPortablePaperRecords(manifest, source.records);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const parsePortableResearchPaperManifest = (
  value: string,
): PortableResearchPaperManifest => {
  const parsed: unknown = JSON.parse(value);
  if (
    !isRecord(parsed) ||
    parsed.format !== PORTABLE_MANUSCRIPT_FORMAT ||
    parsed.schemaVersion !== PORTABLE_MANUSCRIPT_VERSION ||
    !isRecord(parsed.metadata) ||
    typeof parsed.metadata.title !== 'string' ||
    !isRecord(parsed.contributors) ||
    !Array.isArray(parsed.sections) ||
    !Array.isArray(parsed.figures) ||
    !Array.isArray(parsed.references) ||
    !isRecord(parsed.exportStyle) ||
    !isRecord(parsed.submissionMaterials)
  ) {
    throw new Error('Unsupported or invalid research-paper manifest');
  }
  const manifest = parsed as PortableResearchPaperManifest;
  return {
    ...manifest,
    sections: manifest.sections.map((section) => ({
      ...section,
      level: section.level ?? 1,
    })),
  };
};
