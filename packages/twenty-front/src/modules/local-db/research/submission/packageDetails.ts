import {
  parseManuscriptSubmissionExtras,
  type SubmissionRequirementValues,
} from '@/local-db/research/manuscript/manuscriptSubmissionRequirements';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import { journalKeyOf } from '@/local-db/research/paper-text/printSubmissionMaterials';

// What the author has filled in for one journal, besides the paper itself.
// Stored with the other per-journal answers in `submissionExtras`.

export const SHORT_SUMMARY_KEY = 'SHORT_SUMMARY';
export const KEY_FIGURE_KEY = 'KEY_FIGURE';
export const AI_USE_KEY = 'AI_USE';
export const AI_DECLARATION_KEY = 'AI_DECLARATION';

export const SHORT_SUMMARY_MAXIMUM = 500;
export const KEY_FIGURE_MAXIMUM_PIXELS = 600;

export type AiUse = 'NONE' | 'LANGUAGE' | 'DECLARED';

export type PackageManuscript = {
  authorLine?: string | null;
  affiliations?: string | null;
  correspondingAuthor?: string | null;
  contributorDetails?: string | null;
  researchAssets?: string | null;
  competingInterests?: string | null;
  submissionExtras?: string | null;
};

export type PackageAnswers = {
  shortSummary: string;
  // A figure of the paper by its key, or an uploaded picture.
  keyFigure: string;
  aiUse: AiUse | null;
  aiDeclaration: string;
};

export const journalAnswers = (
  manuscript: Pick<PackageManuscript, 'submissionExtras'>,
  style: Pick<JournalStyle, 'id' | 'profileKey' | 'name'>,
): SubmissionRequirementValues =>
  parseManuscriptSubmissionExtras(manuscript.submissionExtras)[
    journalKeyOf(style)
  ] ?? {};

const isAiUse = (value: string | undefined): value is AiUse =>
  value === 'NONE' || value === 'LANGUAGE' || value === 'DECLARED';

export const packageAnswers = (
  manuscript: Pick<PackageManuscript, 'submissionExtras'>,
  style: Pick<JournalStyle, 'id' | 'profileKey' | 'name'>,
): PackageAnswers => {
  const values = journalAnswers(manuscript, style);
  const aiUse = values[AI_USE_KEY];
  return {
    shortSummary: (values[SHORT_SUMMARY_KEY] ?? '').trim(),
    keyFigure: values[KEY_FIGURE_KEY] ?? '',
    aiUse: isAiUse(aiUse) ? aiUse : null,
    aiDeclaration: (values[AI_DECLARATION_KEY] ?? '').trim(),
  };
};
