import {
  type FigureLike,
  type JournalStyle,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { parseManuscriptSubmissionExtras } from '@/local-db/research/manuscript/manuscriptSubmissionRequirements';

export const SUBMISSION_TRACKING_EXTRAS_KEY =
  '__researcher_submission_tracking__';

export type WithManuscript = {
  manuscript?: { id?: string | null } | null;
};

export type DatasetRecord = {
  id: string;
  name?: string | null;
  dataGrid?: string | null;
};

export type SectionRecord = SectionLike & WithManuscript;
export type FigureRecord = Omit<FigureLike, 'sectionId'> &
  WithManuscript & {
    section?: { id?: string | null } | null;
    dataset?: { id?: string | null } | null;
  };
export type ReferenceRecord = ReferenceLike &
  WithManuscript & { project?: { id?: string | null } | null };

export type ManuscriptRecord = {
  id: string;
  updatedAt?: string | null;
  name?: string | null;
  status?: string | null;
  manuscriptType?: string | null;
  targetVenue?: string | null;
  doi?: string | null;
  authorLine?: string | null;
  affiliations?: string | null;
  titlePageExtraLines?: string | null;
  correspondingAuthor?: string | null;
  supplementTitle?: string | null;
  supplementAuthorLine?: string | null;
  supplementAffiliations?: string | null;
  exportStyleOverrides?: string | null;
  submissionExtras?: string | null;
  contributorDetails?: string | null;
  researchAssets?: string | null;
  coverLetter?: string | null;
  highlights?: string | null;
  competingInterests?: string | null;
  suggestedReviewers?: string | null;
  namedValues?: string | null;
  optionalGroups?: string | null;
  targetJournal?: { id?: string | null } | null;
  submissionTracking?: {
    journalConfirmed: boolean;
    submittedAt: string;
    version: string;
  };
};

export const withSubmissionTracking = (
  manuscript: ManuscriptRecord,
): ManuscriptRecord => {
  const values = parseManuscriptSubmissionExtras(manuscript.submissionExtras)[
    SUBMISSION_TRACKING_EXTRAS_KEY
  ];
  return {
    ...manuscript,
    submissionTracking: {
      journalConfirmed: values?.journalConfirmed === 'true',
      submittedAt: values?.submittedAt ?? '',
      version: values?.version ?? '',
    },
  };
};

export type JournalRecord = JournalStyle & { id: string };

export const MANUSCRIPT_GQL = {
  id: true,
  updatedAt: true,
  name: true,
  status: true,
  manuscriptType: true,
  targetVenue: true,
  doi: true,
  authorLine: true,
  affiliations: true,
  titlePageExtraLines: true,
  correspondingAuthor: true,
  supplementTitle: true,
  supplementAuthorLine: true,
  supplementAffiliations: true,
  exportStyleOverrides: true,
  submissionExtras: true,
  contributorDetails: true,
  researchAssets: true,
  coverLetter: true,
  highlights: true,
  competingInterests: true,
  suggestedReviewers: true,
  namedValues: true,
  optionalGroups: true,
  targetJournal: { id: true },
};

// `manuscriptId` is what the lists of a paper's parts are filtered on. Without
// it a save makes the changed part drop out of its list for a moment, and the
// editor someone is typing in closes and opens on another section.
const PAPER_LINK_GQL = { manuscript: { id: true }, manuscriptId: true };

export const SECTION_GQL = {
  id: true,
  name: true,
  sectionType: true,
  placement: true,
  content: true,
  orderIndex: true,
  level: true,
  refKey: true,
  wordLimit: true,
  wordCount: true,
  includeInExport: true,
  optionalGroup: true,
  status: true,
  ...PAPER_LINK_GQL,
};

export const SECTION_SUMMARY_GQL = {
  id: true,
  name: true,
  sectionType: true,
  placement: true,
  orderIndex: true,
  level: true,
  refKey: true,
  wordCount: true,
  includeInExport: true,
  optionalGroup: true,
  status: true,
  ...PAPER_LINK_GQL,
};

export const FIGURE_GQL = {
  id: true,
  name: true,
  refKey: true,
  sourceLabel: true,
  caption: true,
  assetKind: true,
  placement: true,
  imageSource: true,
  imageUrl: true,
  altText: true,
  credit: true,
  widthPercent: true,
  orderIndex: true,
  tableData: true,
  equationLatex: true,
  diagramSource: true,
  dataLinks: true,
  optionalGroup: true,
  ...PAPER_LINK_GQL,
  section: { id: true },
  dataset: { id: true },
};

export const DATASET_GQL = {
  id: true,
  name: true,
  dataGrid: true,
};

export const REFERENCE_GQL = {
  id: true,
  createdAt: true,
  name: true,
  citationKey: true,
  cslType: true,
  authors: true,
  year: true,
  containerTitle: true,
  volume: true,
  issue: true,
  pages: true,
  doi: true,
  url: true,
  cslJson: true,
  optionalGroup: true,
  notes: true,
  ...PAPER_LINK_GQL,
  project: { id: true },
};

export const JOURNAL_GQL = {
  id: true,
  name: true,
  citationMode: true,
  citationStyleId: true,
  figureLabelFormat: true,
  tableLabelFormat: true,
  supplementPrefix: true,
  numberingScope: true,
  crossRefFormat: true,
  figureCaptionPosition: true,
  figureCaptionFontSize: true,
  figureCaptionLineSpacing: true,
  figureCaptionGap: true,
  figureCaptionSpacingAfter: true,
  figureWidthOneColumnMm: true,
  figureWidthTwoColumnsMm: true,
  figureMinimumFontPt: true,
  figureMinimumLinePt: true,
  figureDotsPerInch: true,
  tableCaptionPosition: true,
  figurePageLayout: true,
  supplementStartLayout: true,
  supplementCoverPage: true,
  abstractWordLimit: true,
  abstractWordMinimum: true,
  sectionSkeleton: true,
  keywordMinimum: true,
  keywordMaximum: true,
  requiredArtifacts: true,
  submissionRequirements: true,
  submissionPackage: true,
  profileKey: true,
  lineNumbering: true,
  pageNumbering: true,
  sectionNumbering: true,
  twoColumn: true,
  frontMatterLayout: true,
  titlePageTemplate: true,
  fontFamily: true,
  bodyFontSize: true,
  titleFontSize: true,
  headingFontSize: true,
  subheadingFontSize: true,
  headingColor: true,
  lineSpacing: true,
  abstractLineSpacing: true,
  paragraphSpacingAfter: true,
  paragraphFirstLineIndent: true,
  bodyAlignment: true,
  affiliationAlignment: true,
  affiliationNumberStyle: true,
  affiliationLineSpacing: true,
  affiliationSpacingAfter: true,
  tableStyle: true,
  tableFontSize: true,
  tableLineSpacing: true,
  referenceDocUrl: true,
};

export const sortSections = (sections: SectionLike[]): SectionLike[] =>
  [...sections].sort(
    (first, second) =>
      (first.orderIndex ?? Number.MAX_SAFE_INTEGER) -
      (second.orderIndex ?? Number.MAX_SAFE_INTEGER),
  );

export const belongsTo = (
  record: WithManuscript,
  manuscriptId: string,
): boolean => record.manuscript?.id === manuscriptId;
