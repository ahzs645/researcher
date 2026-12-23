import { type SectionLike } from '@/local-db/research/manuscript/manuscriptTypes';
import { COPERNICUS_PACKAGE } from '@/local-db/research/submission/copernicusPackage';
import {
  arrangeJournalStatements,
  journalStatementStates,
} from '@/local-db/research/submission/journalStatements';

const { statements } = COPERNICUS_PACKAGE;

const section = (
  name: string,
  orderIndex: number,
  extra: Partial<SectionLike> = {},
): SectionLike => ({
  id: name.toLowerCase(),
  name,
  orderIndex,
  placement: 'BACK_MATTER',
  content: `${name} text.`,
  ...extra,
});

const names = (sections: SectionLike[]) => sections.map(({ name }) => name);

describe('arrangeJournalStatements', () => {
  it("puts the statements in the journal's order under its headings", () => {
    const arranged = arrangeJournalStatements(
      [
        section('Funding', 0),
        section('Acknowledgments', 1),
        section('Declaration of competing interests', 2),
        section('CRediT authorship contribution statement', 3),
        section('Sample availability', 4),
        section('Data availability statement', 5),
        section('Code availability', 6),
        section('Results', 0, { placement: 'MAIN' }),
        section('Appendix A: More', 1, { placement: 'MAIN' }),
        section('Further', 0, { placement: 'SUPPLEMENT' }),
      ],
      statements,
    );
    expect(names(arranged)).toEqual([
      'Results',
      'Appendix A: More',
      'Code availability',
      'Data availability',
      'Sample availability',
      'Author contributions',
      'Competing interests',
      'Acknowledgements',
      'Financial support',
      'Further',
    ]);
    expect(arranged.map(({ orderIndex }) => orderIndex)).toEqual(
      arranged.map((_, index) => index),
    );
  });

  it('takes statements out of a Declarations section', () => {
    const arranged = arrangeJournalStatements(
      [
        section('Declarations', 0, {
          content:
            '## Funding\n\nGrant 1.\n\n## Data availability\n\nHere.\n\n### Raw data\n\nThere.',
        }),
      ],
      statements,
    );
    expect(arranged.map(({ name, content }) => [name, content])).toEqual([
      ['Data availability', 'Here.\n\n### Raw data\n\nThere.'],
      ['Financial support', 'Grant 1.'],
    ]);
  });

  it('keeps what else such a section says', () => {
    const arranged = arrangeJournalStatements(
      [
        section('Closing', 0, {
          content: 'First.\n\n## Funding\n\nGrant 1.\n\n## Outlook\n\nMore.',
        }),
      ],
      statements,
    );
    expect(arranged.map(({ name, content }) => [name, content])).toEqual([
      ['Closing', 'First.\n\n## Outlook\n\nMore.'],
      ['Financial support', 'Grant 1.'],
    ]);
  });

  it("uses the paper's own competing-interests text", () => {
    const arranged = arrangeJournalStatements([], statements, 'None at all.');
    expect(arranged).toEqual([
      expect.objectContaining({
        name: 'Competing interests',
        content: 'None at all.',
      }),
    ]);
  });

  it('leaves a section that is not printed out', () => {
    expect(
      arrangeJournalStatements(
        [section('Funding', 0, { includeInExport: false })],
        statements,
      ),
    ).toEqual([]);
  });

  it('changes nothing for a journal without statements', () => {
    const sections = [section('Funding', 0)];
    expect(arrangeJournalStatements(sections, [])).toBe(sections);
  });
});

describe('journalStatementStates', () => {
  it('lets one section stand for code and data', () => {
    const states = journalStatementStates(
      [section('Data and code availability', 0)],
      statements,
    );
    const byHeading = new Map(
      states.map((state) => [state.statement.heading, state]),
    );
    expect(byHeading.get('Data availability')?.coveredBy).toBe(
      'Code and data availability',
    );
    expect(byHeading.get('Code availability')?.coveredBy).toBe(
      'Code and data availability',
    );
    expect(byHeading.get('Code and data availability')?.sectionId).toBe(
      'data and code availability',
    );
  });

  it('points at the section a typed statement is in', () => {
    const state = journalStatementStates(
      [
        section('Declarations', 0, {
          content:
            '## Funding\n\nGrant 1.\n\n## Data availability\n\n[TODO: x]',
        }),
      ],
      statements,
    ).find(({ statement }) => statement.heading === 'Data availability');
    expect(state?.sectionId).toBe('declarations');
    expect(state?.placeholders).toEqual(['[TODO: x]']);
  });
});
