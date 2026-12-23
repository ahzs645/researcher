// An import into a paper that already has a title, authors and a cover letter
// must not put the file's in their place unasked.

const DETAIL_LABELS: Record<string, string> = {
  name: 'title',
  authorLine: 'authors',
  affiliations: 'affiliations',
  correspondingAuthor: 'corresponding author',
  titlePageExtraLines: 'title page lines',
  manuscriptType: 'type',
  status: 'status',
  targetVenue: 'target venue',
  doi: 'DOI',
  supplementTitle: 'supplement title',
  supplementAuthorLine: 'supplement authors',
  supplementAffiliations: 'supplement affiliations',
  exportStyleOverrides: 'export settings',
  coverLetter: 'cover letter',
  highlights: 'highlights',
  competingInterests: 'competing interests',
  suggestedReviewers: 'suggested reviewers',
  submissionExtras: 'submission tracking',
  notes: 'notes',
  progress: 'progress',
  targetDate: 'target date',
};

export const PAPER_DETAIL_FIELDS = Object.keys(DETAIL_LABELS);

const UNTITLED = /^untitled/i;

const isEmptyDetail = (fieldName: string, value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  ((fieldName === 'exportStyleOverrides' || fieldName === 'submissionExtras') &&
    value === '{}') ||
  (fieldName === 'name' && typeof value === 'string' && UNTITLED.test(value));

export type PaperDetails = Record<string, unknown>;

// What the paper has already, and the file says differently, in words.
export const listReplacedPaperDetails = (
  current: PaperDetails,
  update: PaperDetails,
): string[] =>
  Object.entries(update)
    .filter(
      ([fieldName, value]) =>
        !isEmptyDetail(fieldName, value) &&
        !isEmptyDetail(fieldName, current[fieldName]) &&
        current[fieldName] !== value,
    )
    .map(([fieldName]) => DETAIL_LABELS[fieldName] ?? fieldName);

// The update without anything that would replace what the author wrote.
export const withoutReplacedPaperDetails = <TUpdate extends PaperDetails>(
  current: PaperDetails,
  update: TUpdate,
): Partial<TUpdate> =>
  Object.fromEntries(
    Object.entries(update).filter(([fieldName]) =>
      isEmptyDetail(fieldName, current[fieldName]),
    ),
  ) as Partial<TUpdate>;
