import { isDefined } from 'twenty-shared/utils';

import { sortSections } from '@/local-db/research/components/composer/manuscriptComposerData';
import {
  DATASET_OBJECT_NAME,
  type PaperRecords,
} from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  type BuildBundleInput,
  buildManuscriptBundle,
  type ManuscriptBundle,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  findChartDrawingError,
  isChartWithPreview,
} from '@/local-db/research/manuscript/manuscriptChartPreview';
import { type LinkedDataset } from '@/local-db/research/linked-data/namedValues';
import { missingValueText } from '@/local-db/research/paper-text/fillNamedValues';
import { prepareManuscriptBundleWithCsl } from '@/local-db/research/manuscript/manuscriptCslIntegration';
import { parseManuscriptTitlePageExtraLines } from '@/local-db/research/manuscript/manuscriptTitlePage';
import {
  type FigureLike,
  type JournalStyle,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { journalPackageOf } from '@/local-db/research/submission/journalPackage';
import {
  buildSubmissionBundles,
  type SubmissionBundles,
} from '@/local-db/research/submission/submissionBundles';

// A version of the paper from its records, as the journal's package prints it:
// the marked-up files and the line numbers of a reply have to agree with the
// revised paper that is sent along.

// A record as stored, before anything parsed its lists.
type StoredManuscript = Omit<
  BuildBundleInput['manuscript'],
  'titlePageExtraLines'
> & {
  competingInterests?: string | null;
  titlePageExtraLines?: string | null;
};

const withoutChartPreview = async (figure: FigureLike): Promise<FigureLike> => {
  if (
    !isChartWithPreview(figure) ||
    (await findChartDrawingError(figure.diagramSource ?? '')) !== null
  ) {
    return figure;
  }
  const { imageUrl: _preview, ...chart } = figure;
  return chart as FigureLike;
};

export const paperVersionBundles = async (
  records: PaperRecords,
  style: JournalStyle,
): Promise<SubmissionBundles> => {
  const manuscript = records.manuscript[0] as unknown as StoredManuscript;
  const partsOf = <TPart>(objectName: string): TPart[] =>
    (records[objectName] ?? []) as unknown as TPart[];
  const figures: FigureLike[] = [];
  for (const figure of partsOf<FigureLike>('figure')) {
    figures.push(await withoutChartPreview(figure));
  }
  const input: BuildBundleInput = {
    manuscript: {
      ...manuscript,
      titlePageExtraLines: parseManuscriptTitlePageExtraLines(
        manuscript.titlePageExtraLines,
      ),
    },
    sections: sortSections(partsOf<SectionLike>('manuscriptSection')),
    figures,
    references: partsOf<ReferenceLike>('reference'),
    // The data as this version had them, never those of today: a number then
    // prints as it did, or is reported by `describeNumbersOfVersions`.
    datasets: partsOf<LinkedDataset>(DATASET_OBJECT_NAME),
    // A reviewer cannot point to a line that has no number.
    style: { ...style, lineNumbering: true, pageNumbering: true },
  };
  const definition = journalPackageOf(style);
  if (definition !== null) {
    return buildSubmissionBundles(
      input,
      definition,
      manuscript.competingInterests,
    );
  }
  const whole = await prepareManuscriptBundleWithCsl(
    buildManuscriptBundle(input),
  );
  return { whole, main: whole, supplement: null };
};

const describeNumbers = (
  { paperText }: Pick<ManuscriptBundle, 'paperText'>,
  version: string,
): string[] =>
  paperText.usedValueNames
    .map((name) => {
      const state = paperText.values.get(name);
      if (state === undefined || state.status === 'MISSING') {
        return `${version} holds no number for “${name}”. The files say “${missingValueText(name)}” there. ${state?.reason ?? ''}`.trim();
      }
      return state.status === 'STALE'
        ? `“${name}” is ${state.text} in ${version.toLowerCase()}, as it was stored with it. It cannot be confirmed from the data kept there. ${state.reason}`
        : undefined;
    })
    .filter(isDefined);

// A version prints its own numbers. Where it does not hold one, or holds one
// that does not follow from the data kept with it, that has to be said: nobody
// should take it for what the reviewers saw.
export const describeNumbersOfVersions = (
  before: Pick<ManuscriptBundle, 'paperText'> | null,
  after: Pick<ManuscriptBundle, 'paperText'>,
): string[] => [
  ...(before === null ? [] : describeNumbers(before, 'The earlier version')),
  ...describeNumbers(after, 'The later version'),
];
