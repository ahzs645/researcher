// What a journal takes at each stage of a submission, read from the journal
// template's `submissionPackage`. A template without one keeps the general
// submission package.

export type PackageStageId = 'FIRST_SUBMISSION' | 'REVISION' | 'ACCEPTED';

export type PackageFileKind =
  // The paper as one PDF, figures in place.
  | 'MANUSCRIPT_PDF'
  // The paper as a Word file, for typesetting.
  | 'MANUSCRIPT_DOCX'
  | 'SUPPLEMENT_PDF'
  // Every figure as its own file in one ZIP without folders.
  | 'FIGURES_ZIP'
  | 'KEY_FIGURE'
  | 'ABSTRACT_TEXT'
  | 'SHORT_SUMMARY_TEXT';

export type PackageStage = {
  id: PackageStageId;
  label: string;
  description: string;
  files: PackageFileKind[];
  // Made in the Revisions tab and uploaded beside this package.
  alsoNeeds?: string[];
};

export type PackageStatement = {
  // The heading the journal prints.
  heading: string;
  sectionType?: string;
  // Other headings that mean the same, as regular expression sources.
  aliases?: string[];
  // REQUIRED blocks the package, EXPECTED warns, and JOURNAL is written by the
  // journal itself.
  need: 'REQUIRED' | 'EXPECTED' | 'IF_USED' | 'OPTIONAL' | 'JOURNAL';
  // One section that stands for several others, by their headings.
  covers?: string[];
  // A wording the journal gives, for the author to choose.
  standardText?: string;
  hint?: string;
  maximumWords?: number;
};

export type PackageLimits = {
  manuscriptMegabytes?: number;
  supplementMegabytes?: number;
  figurePdfMegabytes?: number;
  figureBitmapMegabytes?: number;
  // Everything uploaded except the supplement.
  totalMegabytes?: number;
  figureMinimumWidthMm?: number;
  figureMinimumDotsPerInch?: number;
};

export type JournalPackageDefinition = {
  // Shown where the rules are explained.
  rulesUrl?: string;
  stages: PackageStage[];
  // In the order the journal prints them, after the appendices and before the
  // references.
  statements: PackageStatement[];
  limits: PackageLimits;
  figures: {
    // `f` gives f01, f02 and so on.
    filePrefix: string;
    // One file per panel, f01a and f01b, instead of one per figure.
    splitPanels: boolean;
    acceptedTypes: string[];
  };
  wordFile: { figuresAtEnd: 'CAPTIONS' | 'NONE' };
  sectionReference: { inText: string; atSentenceStart: string };
  // Without it an equation is referred to by its number in brackets alone.
  equationReference?: { inText: string; atSentenceStart: string };
  citesDataAndCode: boolean;
  aiPolicy?: { url: string; reminder: string; where: string };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const DEFAULTS: Omit<JournalPackageDefinition, 'stages'> = {
  statements: [],
  limits: {},
  figures: {
    filePrefix: 'f',
    splitPanels: false,
    acceptedTypes: ['pdf', 'png', 'jpg', 'tif'],
  },
  wordFile: { figuresAtEnd: 'NONE' },
  sectionReference: { inText: 'Section {n}', atSentenceStart: 'Section {n}' },
  citesDataAndCode: false,
};

// Null for a template without a package of its own, or with one that cannot
// be read: the general package is always there to fall back on.
export const parseJournalPackageDefinition = (
  value: string | null | undefined,
): JournalPackageDefinition | null => {
  if (typeof value !== 'string' || value.trim().length === 0) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.stages)) return null;
  const stages = parsed.stages.filter(
    (stage): stage is PackageStage =>
      isRecord(stage) &&
      typeof stage.id === 'string' &&
      typeof stage.label === 'string' &&
      Array.isArray(stage.files),
  );
  if (stages.length === 0) return null;
  const definition = parsed as Partial<JournalPackageDefinition>;
  return {
    ...DEFAULTS,
    ...definition,
    stages,
    statements: Array.isArray(definition.statements)
      ? definition.statements.filter(
          (statement) => typeof statement?.heading === 'string',
        )
      : [],
    limits: { ...definition.limits },
    figures: { ...DEFAULTS.figures, ...definition.figures },
    wordFile: { ...DEFAULTS.wordFile, ...definition.wordFile },
    sectionReference: {
      ...DEFAULTS.sectionReference,
      ...definition.sectionReference,
    },
  };
};
