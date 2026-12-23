import {
  buildManuscriptBundle,
  type BuildBundleInput,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  buildSectionSkeleton,
  parseJournalSectionSkeleton,
} from '@/local-db/research/manuscript/manuscriptScaffold';
import {
  validateSubmission,
  type SubmissionMaterials,
} from '@/local-db/research/manuscript/manuscriptSubmission';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import { getResearchStarterRecords } from '@/local-db/research/researchSeedRecords';

const copernicus = getResearchStarterRecords().journalTemplate.find(
  ({ profileKey }) => profileKey === 'copernicus-publications',
) as JournalStyle;

const check = (
  sections: Array<[name: string, content: string, sectionType?: string]>,
  id: string,
  {
    style = copernicus,
    materials = {},
  }: { style?: JournalStyle; materials?: SubmissionMaterials } = {},
) => {
  const input: BuildBundleInput = {
    manuscript: { id: 'paper', name: 'A paper', authorLine: 'A. Author' },
    style,
    sections: sections.map(([name, content, sectionType], index) => ({
      id: `s${index}`,
      name,
      content,
      sectionType,
      orderIndex: index,
      placement: 'MAIN',
    })),
    figures: [],
    references: [],
  };
  return validateSubmission(
    buildManuscriptBundle(input),
    materials,
  ).checks.find((candidate) => candidate.id === id);
};

describe('Copernicus readiness', () => {
  it('accepts "Financial support" as the funding statement', () => {
    expect(
      check([['Financial support', 'Grant 1.']], 'funding')?.severity,
    ).toBe('READY');
    expect(
      check([['Declarations', '## Financial support\n\nGrant 1.']], 'funding')
        ?.severity,
    ).toBe('READY');
    expect(check([['Money', 'Grant 1.', 'FUNDING']], 'funding')?.severity).toBe(
      'READY',
    );
    expect(check([['Results', 'Text.']], 'funding')).toMatchObject({
      severity: 'WARNING',
      detail: expect.stringContaining('Financial support'),
    });
  });

  it('asks for author contributions and competing interests in its wording', () => {
    const paper: Array<[string, string]> = [['Results', 'Text.']];

    expect(check(paper, 'author-contribution')).toMatchObject({
      severity: 'WARNING',
      detail: expect.stringContaining('Author contribution'),
    });
    expect(check(paper, 'competing-section')?.detail).toContain(
      'The authors declare that they have no conflict of interest.',
    );
    expect(
      check([['Author contribution', 'AA wrote it.']], 'author-contribution')
        ?.severity,
    ).toBe('READY');
    expect(
      check(paper, 'author-contribution', { style: { name: 'Other' } }),
    ).toBeUndefined();
  });

  it('asks for code availability only when the text mentions code', () => {
    expect(
      check([['Results', 'Morse code of nature.']], 'code-availability'),
    ).toBeUndefined();
    expect(
      check([['Methods', 'Fitted with a Python script.']], 'code-availability')
        ?.severity,
    ).toBe('WARNING');
    expect(
      check(
        [
          ['Methods', 'Fitted with a Python script.'],
          ['Code and data availability', 'See the archive.'],
        ],
        'code-availability',
      )?.severity,
    ).toBe('READY');
  });

  it('checks the 500-character short summary', () => {
    const paper: Array<[string, string]> = [['Results', 'Text.']];
    const withSummary = (summary: string) => ({
      materials: {
        submissionExtras: JSON.stringify({
          'copernicus-publications': { SHORT_SUMMARY: summary },
        }),
      },
    });

    expect(check(paper, 'journal-requirement-SHORT_SUMMARY')?.severity).toBe(
      'WARNING',
    );
    expect(
      check(
        paper,
        'journal-requirement-SHORT_SUMMARY',
        withSummary('a'.repeat(500)),
      ),
    ).toMatchObject({ severity: 'READY', detail: '500 of 500 characters' });
    expect(
      check(
        paper,
        'journal-requirement-SHORT_SUMMARY',
        withSummary('a'.repeat(501)),
      ),
    ).toMatchObject({ severity: 'WARNING', detail: '501 of 500 characters' });
  });

  it('starts a new paper with the sections the journal asks for', () => {
    expect(parseJournalSectionSkeleton(copernicus.sectionSkeleton)).not.toBe(
      null,
    );
    const names = buildSectionSkeleton('JOURNAL_PAPER', copernicus).map(
      ({ name }) => name,
    );
    expect(names.slice(-7)).toEqual([
      'Code availability',
      'Data availability',
      'Author contribution',
      'Competing interests',
      'Acknowledgements',
      'Financial support',
      'References',
    ]);
  });
});
