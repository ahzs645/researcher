import {
  parseManuscriptSubmissionExtras,
  serializeManuscriptSubmissionExtras,
} from '@/local-db/research/manuscript/manuscriptSubmissionRequirements';

// The texts a paper keeps beside its sections. All of them print with its
// numbers and optional passages, so a number that gets another name, or a
// group that is dissolved, has to be followed here too.
export const MANUSCRIPT_TEXT_PLACES = {
  name: 'the title',
  supplementTitle: 'the supplement title',
  coverLetter: 'the cover letter',
  highlights: 'the highlights',
  competingInterests: 'the competing interests',
  suggestedReviewers: 'the suggested reviewers',
  submissionExtras: 'the answers for a journal',
} as const;

export type ManuscriptTextField = keyof typeof MANUSCRIPT_TEXT_PLACES;

export type ManuscriptTexts = {
  [field in ManuscriptTextField]?: string | null;
};

export const MANUSCRIPT_TEXT_FIELDS = Object.keys(
  MANUSCRIPT_TEXT_PLACES,
) as ManuscriptTextField[];

// Changes the words of a field and nothing else. The answers for the journals
// are stored together as JSON, which has words inside.
export const changeManuscriptText = (
  field: ManuscriptTextField,
  stored: string,
  change: (text: string) => string,
): string => {
  if (field !== 'submissionExtras') return change(stored);
  let isChanged = false;
  const changed = Object.fromEntries(
    Object.entries(parseManuscriptSubmissionExtras(stored)).map(
      ([journal, answers]) => [
        journal,
        Object.fromEntries(
          Object.entries(answers).map(([key, answer]) => {
            // A picture, not words.
            const next = answer.startsWith('data:') ? answer : change(answer);
            isChanged = isChanged || next !== answer;
            return [key, next];
          }),
        ),
      ],
    ),
  );
  return isChanged ? serializeManuscriptSubmissionExtras(changed) : stored;
};

export const readManuscriptText = (
  field: ManuscriptTextField,
  stored: string | null | undefined,
): string => {
  const texts: string[] = [];
  changeManuscriptText(field, stored ?? '', (text) => {
    texts.push(text);
    return text;
  });
  return texts.join('\n\n');
};
