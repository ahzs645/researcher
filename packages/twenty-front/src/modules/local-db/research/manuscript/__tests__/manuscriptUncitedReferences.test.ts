import {
  buildManuscriptBundle,
  type BuildBundleInput,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { prepareManuscriptBundleWithCsl } from '@/local-db/research/manuscript/manuscriptCslIntegration';
import { buildJatsArticle } from '@/local-db/research/manuscript/manuscriptJatsExport';
import { validateSubmission } from '@/local-db/research/manuscript/manuscriptSubmission';

const input = (
  content: string,
  style: BuildBundleInput['style'] = {},
): BuildBundleInput => ({
  manuscript: { id: 'paper', name: 'A paper', authorLine: 'A. Author' },
  style: { citationMode: 'AUTHOR_DATE', ...style },
  sections: [{ id: 'intro', name: 'Introduction', placement: 'MAIN', content }],
  figures: [],
  references: [
    {
      id: 'r1',
      citationKey: 'cited2020',
      name: 'Used',
      authors: 'Cited, A.',
      year: 2020,
    },
    {
      id: 'r2',
      citationKey: 'spare2021',
      name: 'Unused',
      authors: 'Spare, B.',
      year: 2021,
    },
  ],
});

const uncitedCheck = (bundle: ReturnType<typeof buildManuscriptBundle>) =>
  validateSubmission(bundle, {}).checks.find(
    ({ id }) => id === 'uncited-references',
  );

describe('uncited references', () => {
  it('stay out of the printed reference list and are named in readiness', () => {
    const bundle = buildManuscriptBundle(input('Known [@cited2020].'));

    expect(bundle.bibliography.map(({ key }) => key)).toEqual(['cited2020']);
    expect(bundle.fullMarkdown).not.toContain('Unused');
    expect(uncitedCheck(bundle)).toMatchObject({
      severity: 'WARNING',
      target: 'references',
      detail: expect.stringContaining('spare2021'),
    });
  });

  it('print when the format asks for them', () => {
    const bundle = buildManuscriptBundle(
      input('Known [@cited2020].', { includeUncitedReferences: true }),
    );

    expect(bundle.bibliography.map(({ key }) => key)).toEqual([
      'cited2020',
      'spare2021',
    ]);
    expect(uncitedCheck(bundle)?.detail).toContain('will be printed');
  });

  it('all print while no citation is linked, so an imported list survives', () => {
    const bundle = buildManuscriptBundle(input('Typed by hand (Cited, 2020).'));

    expect(bundle.bibliography).toHaveLength(2);
    expect(uncitedCheck(bundle)?.severity).toBe('WARNING');
  });

  it('say nothing when every reference is cited', () => {
    expect(
      uncitedCheck(
        buildManuscriptBundle(input('Known [@cited2020; @spare2021].')),
      ),
    ).toBeUndefined();
  });

  it('stay out of the list a journal citation style prints', async () => {
    const bundle = await prepareManuscriptBundleWithCsl(
      buildManuscriptBundle(
        input('Known [@cited2020].', {
          citationStyleId: 'copernicus-publications',
        }),
      ),
    );

    expect(bundle.citationProvenance.engineOutcome).toBe('applied');
    expect(bundle.bibliography.map(({ key }) => key)).toEqual(['cited2020']);
  });

  it('stay out of the JATS reference list', () => {
    const xml = buildJatsArticle(
      buildManuscriptBundle(input('Known [@cited2020].')),
    );

    expect(xml).toContain('Used');
    expect(xml).not.toContain('Unused');
  });

  it('warns about a key typed without brackets', () => {
    const bundle = buildManuscriptBundle(
      input('Known [@cited2020], as @spare2021 showed; mail a@spare2021.org.'),
    );

    expect(bundle.warnings).toEqual([
      'Section "Introduction" mentions @spare2021 without brackets; write [@spare2021] to cite it',
    ]);
  });
});
