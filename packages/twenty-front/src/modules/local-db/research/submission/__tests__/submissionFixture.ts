import { type BuildBundleInput } from '@/local-db/research/manuscript/manuscriptAssembly';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import { COPERNICUS_PACKAGE } from '@/local-db/research/submission/copernicusPackage';
import {
  AI_USE_KEY,
  KEY_FIGURE_KEY,
  type PackageManuscript,
  SHORT_SUMMARY_KEY,
} from '@/local-db/research/submission/packageDetails';

// A made-up paper that is ready for a Copernicus journal.

export const COPERNICUS_STYLE: JournalStyle = {
  id: 'journal',
  name: 'Copernicus (AMT, ACP)',
  profileKey: 'copernicus-publications',
  citationMode: 'AUTHOR_DATE',
  citationStyleId: 'copernicus-publications',
  figureLabelFormat: 'Figure {n}',
  tableLabelFormat: 'Table {n}',
  crossRefFormat: 'Fig. {n}',
  supplementPrefix: 'S',
  sectionNumbering: true,
  lineNumbering: true,
  pageNumbering: true,
  submissionPackage: JSON.stringify(COPERNICUS_PACKAGE),
};

// A PNG header that says how large the picture is, and nothing after it.
export const pngOfSize = (width: number, height = 100): string => {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
};

const figure = (key: string, extra: object) => ({
  id: key,
  refKey: key,
  name: key,
  assetKind: 'FIGURE',
  placement: 'MAIN',
  caption: `Caption of ${key}.`,
  imageUrl: pngOfSize(2000),
  ...extra,
});

export const paperInput = (): BuildBundleInput => ({
  manuscript: {
    id: 'paper',
    name: 'A made-up paper',
    authorLine: 'Ada Birch [1,1*]; Carl Dune [2]',
    affiliations: '1 First Institute\n2 Second Institute',
    correspondingAuthor: 'Ada Birch (ada@example.org)',
  },
  style: COPERNICUS_STYLE,
  sections: [
    {
      id: 'abstract',
      name: 'Abstract',
      sectionType: 'ABSTRACT',
      placement: 'FRONT_MATTER',
      orderIndex: 0,
      content: 'What was found.',
    },
    {
      id: 'intro',
      name: 'Introduction',
      sectionType: 'INTRODUCTION',
      placement: 'MAIN',
      orderIndex: 1,
      content:
        'Known since [@alpha2020]. See [#fig-one], [#fig-extra] and [#sec:further-checks].\n\n[[asset:fig-one]]',
    },
    {
      id: 'results',
      name: 'Results',
      sectionType: 'RESULTS',
      placement: 'MAIN',
      orderIndex: 2,
      content: 'As [#tab-one] says.\n\n[[asset:tab-one]]\n\n[[asset:fig-two]]',
    },
    {
      id: 'funding',
      name: 'Funding',
      sectionType: 'FUNDING',
      placement: 'BACK_MATTER',
      orderIndex: 3,
      content: 'Grant 1.',
    },
    {
      id: 'conflicts',
      name: 'Conflicts of interest',
      placement: 'BACK_MATTER',
      orderIndex: 4,
      content: 'The authors declare that they have no conflict of interest.',
    },
    {
      id: 'contributions',
      name: 'Author contribution',
      placement: 'BACK_MATTER',
      orderIndex: 5,
      content: 'AB did it.',
    },
    {
      id: 'data',
      name: 'Data availability',
      sectionType: 'DATA_AVAILABILITY',
      placement: 'BACK_MATTER',
      orderIndex: 6,
      content: 'At https://doi.org/10.5281/zenodo.1 [@data2021].',
    },
    {
      id: 'further',
      name: 'Further checks',
      placement: 'SUPPLEMENT',
      orderIndex: 0,
      content:
        'Beside [#fig-one] of [#sec:results]. After [@beta2019; @alpha2020].\n\n[[asset:fig-extra]]',
    },
  ],
  figures: [
    figure('fig-one', { orderIndex: 0 }),
    figure('fig-two', { orderIndex: 1 }),
    figure('fig-extra', { orderIndex: 2, placement: 'SUPPLEMENT' }),
    figure('tab-one', {
      orderIndex: 3,
      assetKind: 'TABLE',
      imageUrl: null,
      tableData: '| a | b |\n| --- | --- |\n| 1 | 2 |',
    }),
  ],
  references: [
    {
      id: 'alpha',
      citationKey: 'alpha2020',
      name: 'Alpha',
      authors: 'Alpha, A.',
      year: 2020,
    },
    {
      id: 'beta',
      citationKey: 'beta2019',
      name: 'Beta',
      authors: 'Beta, B.',
      year: 2019,
    },
    {
      id: 'data',
      citationKey: 'data2021',
      name: 'Data',
      authors: 'Birch, A.',
      year: 2021,
      doi: '10.5281/zenodo.1',
    },
  ],
});

export const withSection = (
  input: BuildBundleInput,
  sectionId: string,
  change: Partial<BuildBundleInput['sections'][number]>,
): BuildBundleInput => ({
  ...input,
  sections: input.sections.map((section) =>
    section.id === sectionId ? { ...section, ...change } : section,
  ),
});

export const answers = (values: Record<string, string>): string =>
  JSON.stringify({ 'copernicus-publications': values });

export const READY_ANSWERS = {
  [SHORT_SUMMARY_KEY]: 'We found it.',
  [AI_USE_KEY]: 'NONE',
  [KEY_FIGURE_KEY]: 'fig-one',
};

export const packageManuscript = (
  overrides: Partial<PackageManuscript> = {},
): PackageManuscript => {
  const { authorLine, affiliations, correspondingAuthor } =
    paperInput().manuscript;
  return {
    authorLine,
    affiliations,
    correspondingAuthor,
    submissionExtras: answers(READY_ANSWERS),
    ...overrides,
  };
};
