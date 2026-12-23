import {
  parseManuscriptSubmissionExtras,
  serializeManuscriptSubmissionExtras,
  submissionJournalKey,
} from '@/local-db/research/manuscript/manuscriptSubmissionRequirements';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';

import {
  type PaperTextContext,
  paperTextContextOf,
  type PaperTextManuscript,
  resolveSectionText,
} from './resolvePaperText';
import { type PaperTextProblem, type PaperTextReport } from './paperTextTypes';

const MATERIAL_LABELS = {
  coverLetter: 'The cover letter',
  highlights: 'The highlights',
  competingInterests: 'The competing interests',
  suggestedReviewers: 'The suggested reviewers',
} as const;

type MaterialField = keyof typeof MATERIAL_LABELS;

type MaterialsJournal = Pick<JournalStyle, 'id' | 'profileKey' | 'name'>;

// The key its answers are stored under in `submissionExtras`.
export const journalKeyOf = ({
  id,
  profileKey,
  name,
}: MaterialsJournal): string =>
  submissionJournalKey({
    id: id?.trim() || profileKey?.trim() || name || 'journal',
    profileKey,
  });

// Only the answers for the journal at hand: what is wrong with another's must
// not hold this one up.
const printExtras = (
  extras: string,
  journal: MaterialsJournal,
  context: PaperTextContext,
  problems: PaperTextProblem[],
  printReferences: (text: string) => string,
): string => {
  const all = parseManuscriptSubmissionExtras(extras);
  const key = journalKeyOf(journal);
  const answers = all[key];
  if (answers === undefined) return extras;
  const printed: Record<string, string> = {};
  for (const [name, answer] of Object.entries(answers)) {
    const label = name.toLowerCase().replaceAll('_', ' ');
    // A picture, not words.
    if (answer.startsWith('data:')) {
      printed[name] = answer;
      continue;
    }
    const resolved = resolveSectionText(answer, context, `The ${label}`);
    printed[name] = printReferences(resolved.text);
    problems.push(...resolved.problems);
  }
  return serializeManuscriptSubmissionExtras({ ...all, [key]: printed });
};

// The papers that go along with a submission, with their numbers and references
// filled in as in the text. `paperText` holds the numbers as they were worked out for it.
export const printSubmissionMaterials = <
  TMaterials extends { [key in MaterialField]?: string | null } & {
    submissionExtras?: string | null;
  },
>(
  materials: TMaterials,
  manuscript: PaperTextManuscript,
  paperText: PaperTextReport,
  journal: MaterialsJournal,
  // From createReferencePrinter, for the paper they go with.
  printReferences: (text: string) => string,
): { materials: TMaterials; problems: PaperTextProblem[] } => {
  const context = paperTextContextOf(manuscript, paperText);
  const problems: PaperTextProblem[] = [];
  const printed = { ...materials };
  for (const [field, label] of Object.entries(MATERIAL_LABELS)) {
    const text = materials[field as MaterialField];
    if (typeof text !== 'string') continue;
    const resolved = resolveSectionText(text, context, label);
    printed[field as MaterialField] = printReferences(
      resolved.text,
    ) as TMaterials[MaterialField];
    problems.push(...resolved.problems);
  }
  if (typeof materials.submissionExtras === 'string') {
    printed.submissionExtras = printExtras(
      materials.submissionExtras,
      journal,
      context,
      problems,
      printReferences,
    ) as TMaterials['submissionExtras'];
  }
  return { materials: printed, problems };
};
