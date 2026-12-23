import { type BuildBundleInput } from '@/local-db/research/manuscript/manuscriptAssembly';
import { type SubmissionCheck } from '@/local-db/research/manuscript/manuscriptSubmission';
import { resolvePaperText } from '@/local-db/research/paper-text/resolvePaperText';
import { COPERNICUS_PACKAGE } from '@/local-db/research/submission/copernicusPackage';
import {
  checkPackageSizes,
  type PackageFile,
} from '@/local-db/research/submission/createJournalPackage';
import { type PackageStageId } from '@/local-db/research/submission/journalPackageDefinition';
import { checkJournalPackage } from '@/local-db/research/submission/packageChecks';
import {
  AI_DECLARATION_KEY,
  AI_USE_KEY,
  KEY_FIGURE_KEY,
  type PackageManuscript,
  SHORT_SUMMARY_KEY,
} from '@/local-db/research/submission/packageDetails';
import {
  bitmapPixelSize,
  packageFigureNames,
} from '@/local-db/research/submission/packageFigures';
import { buildSubmissionBundles } from '@/local-db/research/submission/submissionBundles';

import {
  answers,
  packageManuscript,
  paperInput,
  pngOfSize,
  READY_ANSWERS,
  withSection,
} from './submissionFixture';

const check = async (
  input: BuildBundleInput = paperInput(),
  manuscript: PackageManuscript = packageManuscript(),
  stageId: PackageStageId = 'FIRST_SUBMISSION',
) => {
  const stage = COPERNICUS_PACKAGE.stages.find(({ id }) => id === stageId);
  if (stage === undefined) throw new Error('no such stage');
  const { whole } = await buildSubmissionBundles(
    input,
    COPERNICUS_PACKAGE,
    manuscript.competingInterests,
  );
  return checkJournalPackage({
    bundle: whole,
    sections: resolvePaperText(input).sections,
    manuscript,
    materials: { submissionExtras: manuscript.submissionExtras },
    definition: COPERNICUS_PACKAGE,
    stage,
  });
};

const about = (checks: SubmissionCheck[], label: string) =>
  checks
    .filter((item) => item.label === label)
    .map(({ severity, detail }) => `${severity} ${detail}`);

const withAnswers = (values: Record<string, string>) =>
  packageManuscript({
    submissionExtras: answers({ ...READY_ANSWERS, ...values }),
  });

const withFigure = (imageUrl: string, widthPercent = 100) => {
  const input = paperInput();
  return {
    ...input,
    figures: input.figures.map((figure) =>
      figure.id === 'fig-one' ? { ...figure, imageUrl, widthPercent } : figure,
    ),
  };
};

describe('checkJournalPackage', () => {
  it('passes a paper that has everything', async () => {
    const { checks, ready } = await check();
    expect(checks.filter(({ severity }) => severity !== 'READY')).toEqual([]);
    expect(ready).toBe(true);
  });

  it('blocks on each statement the journal requires', async () => {
    for (const [id, label] of [
      ['data', 'Data availability'],
      ['contributions', 'Author contributions'],
      ['conflicts', 'Competing interests'],
    ]) {
      const input = paperInput();
      const { checks, ready } = await check({
        ...input,
        sections: input.sections.filter((section) => section.id !== id),
      });
      expect(ready).toBe(false);
      expect(about(checks, label)[0]).toMatch(/^ERROR The section is missing/);
    }
  });

  it('only advises on financial support', async () => {
    const input = paperInput();
    const { checks, ready } = await check({
      ...input,
      sections: input.sections.filter(({ id }) => id !== 'funding'),
    });
    expect(ready).toBe(true);
    expect(about(checks, 'Financial support')[0]).toMatch(/^WARNING/);
  });

  it('asks for a code section once there is code', async () => {
    const manuscript = packageManuscript({
      researchAssets: JSON.stringify([
        { id: 'a', kind: 'CODE', title: 'Scripts', doi: '10.5281/zenodo.2' },
      ]),
    });
    const { checks } = await check(paperInput(), manuscript);
    expect(about(checks, 'Code availability')[0]).toMatch(/^ERROR/);
    expect(about(checks, 'Scripts')[0]).toMatch(
      /^WARNING Not in the reference list/,
    );
  });

  it('says which data have no home, no DOI or no citation', async () => {
    const assets = [
      { id: 'a', kind: 'DATA', title: 'Nowhere' },
      { id: 'b', kind: 'DATA', title: 'Link', url: 'https://example.org/x' },
      { id: 'c', kind: 'DATA', title: 'Private', accessNote: 'Ask.' },
      { id: 'd', kind: 'DATA', title: 'Cited', doi: '10.5281/zenodo.1' },
      { id: 'e', kind: 'DATA', title: 'Wrong', doi: 'zenodo.1' },
      {
        id: 'f',
        kind: 'DATA',
        title: 'Other',
        doi: '10.5281/zenodo.9',
        referenceKey: 'data2021',
      },
    ];
    const { checks } = await check(
      paperInput(),
      packageManuscript({ researchAssets: JSON.stringify(assets) }),
    );
    expect(about(checks, 'Nowhere')[0]).toMatch(/^ERROR Add its DOI/);
    expect(about(checks, 'Link')[0]).toMatch(/^WARNING A link without a DOI/);
    expect(about(checks, 'Private')).toEqual([]);
    expect(about(checks, 'Cited')).toEqual(['READY Has a DOI and is cited']);
    expect(about(checks, 'Wrong')[0]).toMatch(/^ERROR .*not a DOI/);
    expect(about(checks, 'Other')[0]).toMatch(
      /^WARNING The reference data2021 has another DOI/,
    );
  });

  it('counts the short summary to the character', async () => {
    const at = async (length: number) =>
      about(
        (
          await check(
            paperInput(),
            withAnswers({ [SHORT_SUMMARY_KEY]: 'a'.repeat(length) }),
          )
        ).checks,
        'Short summary',
      );
    expect(await at(0)).toEqual(['ERROR Write the short summary']);
    expect(await at(500)).toEqual(['READY 500 of 500 characters']);
    expect(await at(501)).toEqual([
      'ERROR 501 characters. The journal takes 500, spaces included.',
    ]);
  });

  it('blocks on placeholders wherever they are', async () => {
    const input = withSection(paperInput(), 'intro', {
      content: 'Known since [TODO: cite].',
    });
    const { checks, ready } = await check(input, {
      ...packageManuscript(),
    });
    expect(ready).toBe(false);
    expect(about(checks, 'Introduction')).toContain(
      'ERROR Still to be written: [TODO: cite]',
    );
    const authors = await check({
      ...paperInput(),
      manuscript: {
        ...paperInput().manuscript,
        authorLine: '[Authors to be added]',
      },
    });
    expect(about(authors.checks, 'Authors')).toContain(
      'ERROR Still to be written: [Authors to be added]',
    );
  });

  it('blocks on references that lead nowhere', async () => {
    const { checks, ready } = await check(
      withSection(paperInput(), 'results', {
        content: 'See [#fig-none] and [#sec:nowhere].',
      }),
    );
    expect(ready).toBe(false);
    expect(about(checks, 'Broken cross-reference')).toHaveLength(2);
  });

  it('points out numbers typed by hand and hidden addresses', async () => {
    const { checks, ready } = await check(
      withSection(paperInput(), 'results', {
        content:
          'As in Sect. 3.2 and Figure 4, see [our site](https://example.org). Not `Fig. 9`.',
      }),
    );
    expect(ready).toBe(true);
    const found = about(checks, 'Results').join('\n');
    expect(found).toContain('Sect. 3.2, Figure 4');
    expect(found).not.toContain('Fig. 9');
    expect(found).toContain('our site');
  });

  it('wants the AI declaration to be in the paper', async () => {
    const declared = {
      [AI_USE_KEY]: 'DECLARED',
      [AI_DECLARATION_KEY]: 'Tool X drew  the scheme.',
    };
    const missing = await check(paperInput(), withAnswers(declared));
    expect(about(missing.checks, 'Use of AI tools')[0]).toMatch(
      /^ERROR The declaration is not in the paper/,
    );
    const present = await check(
      withSection(paperInput(), 'results', {
        content: 'As said. Tool X drew the scheme.',
      }),
      withAnswers(declared),
    );
    expect(about(present.checks, 'Use of AI tools')).toEqual([
      'READY The declaration is in the paper',
    ]);
    const unanswered = await check(
      paperInput(),
      withAnswers({ [AI_USE_KEY]: '' }),
    );
    expect(about(unanswered.checks, 'Use of AI tools')[0]).toMatch(/^WARNING/);
  });

  it('asks for the key figure only once the paper is accepted', async () => {
    const without = withAnswers({ [KEY_FIGURE_KEY]: 'fig-gone' });
    const first = await check(paperInput(), without);
    expect(about(first.checks, 'Key figure')).toEqual([]);
    const final = await check(paperInput(), without, 'ACCEPTED');
    expect(about(final.checks, 'Key figure')[0]).toMatch(/^ERROR/);
  });

  // 80 mm at 300 dpi is 944.9 pixels.
  it('measures a picture against 300 dpi at 8 cm', async () => {
    const at = async (width: number, stage: PackageStageId, percent = 60) =>
      about(
        (await check(withFigure(pngOfSize(width), percent), undefined, stage))
          .checks,
        'Figure 1',
      );
    expect((await at(944, 'ACCEPTED'))[0]).toMatch(/^ERROR 944 pixels wide/);
    expect((await at(944, 'FIRST_SUBMISSION'))[0]).toMatch(/^WARNING/);
    expect(await at(945, 'ACCEPTED')).toEqual([]);
    // Across the page, 120 mm, the same picture has 200 dpi.
    expect((await at(945, 'ACCEPTED', 100))[0]).toMatch(
      /^WARNING 200 dpi if it is printed 120 mm wide/,
    );
  });

  it('refuses a picture that is only a link', async () => {
    const { checks } = await check(withFigure('https://example.org/a.png'));
    expect(about(checks, 'Figure 1')[0]).toMatch(/^ERROR .*link to a website/);
  });
});

describe('checkPackageSizes', () => {
  const file = (kind: PackageFile['kind'], length: number): PackageFile => ({
    kind,
    name: kind,
    bytes: { length } as Uint8Array,
  });
  const figure = (name: string, length: number) => ({
    name,
    bytes: { length } as Uint8Array,
    figure: { label: 'Figure 1' } as never,
  });
  const sizes = (
    files: PackageFile[],
    figures: ReturnType<typeof figure>[] = [],
    isFinal = true,
  ) =>
    checkPackageSizes(files, figures, COPERNICUS_PACKAGE, isFinal).map(
      ({ id }) => id,
    );

  it('holds each file to its own limit', () => {
    expect(sizes([file('MANUSCRIPT_PDF', 50_000_000)], [], false)).toEqual([]);
    expect(sizes([file('MANUSCRIPT_PDF', 50_000_001)], [], false)).toEqual([
      'size-manuscript',
    ]);
    expect(sizes([file('SUPPLEMENT_PDF', 50_000_001)])).toEqual([
      'size-supplement',
    ]);
    expect(
      sizes([], [figure('f01.pdf', 2_000_000), figure('f02.png', 5_000_000)]),
    ).toEqual([]);
    expect(
      sizes([], [figure('f01.pdf', 2_000_001), figure('f02.png', 5_000_001)]),
    ).toEqual(['size-f01.pdf', 'size-f02.png']);
  });

  it('adds the final files up without the supplement', () => {
    const files = [
      file('MANUSCRIPT_DOCX', 10_000_000),
      file('FIGURES_ZIP', 20_000_000),
      file('SUPPLEMENT_PDF', 40_000_000),
    ];
    expect(sizes(files)).toEqual([]);
    expect(sizes([...files, file('KEY_FIGURE', 1)])).toEqual(['size-total']);
  });
});

describe('packageFigureNames', () => {
  const figures = (...numbers: string[]) =>
    numbers.map((number) => ({ number }) as never);

  it('counts f01, f02 and on', () => {
    expect(
      packageFigureNames(figures('1', '2', '3'), COPERNICUS_PACKAGE),
    ).toEqual(['f01', 'f02', 'f03']);
  });

  it('takes panels apart only where the journal wants that', () => {
    const numbers = figures('1a', '1b', '2', '3a');
    expect(packageFigureNames(numbers, COPERNICUS_PACKAGE)).toEqual([
      'f01',
      'f02',
      'f03',
      'f04',
    ]);
    expect(
      packageFigureNames(numbers, {
        figures: { ...COPERNICUS_PACKAGE.figures, splitPanels: true },
      }),
    ).toEqual(['f01a', 'f01b', 'f02', 'f03a']);
  });
});

describe('bitmapPixelSize', () => {
  it('reads a JPEG past its first segments', () => {
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 2, 0, 3, 0, 1,
      0, 0, 0,
    ]);
    expect(bitmapPixelSize(jpeg)).toEqual({ width: 768, height: 512 });
  });

  it('is null for anything else', () => {
    expect(bitmapPixelSize(new Uint8Array(40))).toBeNull();
  });
});
