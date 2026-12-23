import {
  buildManuscriptBundle,
  type BuildBundleInput,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { isAtSentenceStart } from '@/local-db/research/manuscript/manuscriptSentenceStart';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import { COPERNICUS_PACKAGE } from '@/local-db/research/submission/copernicusPackage';

const COPERNICUS: JournalStyle = {
  sectionNumbering: true,
  crossRefFormat: 'Fig. {n}',
  submissionPackage: JSON.stringify(COPERNICUS_PACKAGE),
};

const input = (
  overrides: Partial<BuildBundleInput> = {},
): BuildBundleInput => ({
  manuscript: { id: 'paper', name: 'Paper' },
  sections: [
    { id: 'intro', name: 'Introduction', orderIndex: 0 },
    {
      id: 'methods',
      name: 'Methods',
      orderIndex: 1,
      content: '## Sites\n\nText.\n\n## Fitting\n\nText.',
    },
    {
      id: 'results',
      name: 'Results',
      orderIndex: 2,
      refKey: 'findings',
      content: '## Sites\n\nText.',
    },
    {
      id: 'checks',
      name: 'Further checks',
      placement: 'SUPPLEMENT',
      orderIndex: 0,
    },
  ],
  figures: [],
  references: [],
  style: COPERNICUS,
  ...overrides,
});

const withText = (content: string, style: JournalStyle = COPERNICUS) => {
  const base = input({ style });
  const bundle = buildManuscriptBundle({
    ...base,
    sections: base.sections.map((section) =>
      section.id === 'intro' ? { ...section, content } : section,
    ),
  });
  const prose = bundle.nodes.find((node) => node.kind === 'prose');
  return {
    text: prose?.kind === 'prose' ? prose.markdown.trim() : '',
    warnings: bundle.warnings,
  };
};

describe('section references', () => {
  it("prints the section's number in the journal's form", () => {
    expect(
      withText('As shown in [#sec:methods], and in [#sec:fitting].').text,
    ).toBe('As shown in Sect. 2, and in Sect. 2.2.');
  });

  it('spells the word out where a sentence starts', () => {
    expect(
      withText('[#sec:methods] says how. It works. [#sec:fitting] says why.')
        .text,
    ).toBe('Section 2 says how. It works. Section 2.2 says why.');
  });

  it('numbers a supplement section as S1', () => {
    expect(withText('See [#sec:further-checks].').text).toBe('See Sect. S1.');
  });

  it("prefers the section's own key", () => {
    expect(withText('See [#sec:findings].').text).toBe('See Sect. 3.');
  });

  it('reports a title that two sections share, and takes the longer key', () => {
    const { text, warnings } = withText(
      'See [#sec:sites] and [#sec:methods/sites] and [#sec:findings/sites].',
    );
    expect(text).toBe('See [#sec:sites] and Sect. 2.1 and Sect. 3.1.');
    expect(warnings).toEqual([
      'Section "Introduction" references unknown section [#sec:sites]',
    ]);
  });

  it('renumbers when a section moves', () => {
    const base = input();
    const moved = buildManuscriptBundle({
      ...base,
      sections: base.sections.map((section) =>
        section.id === 'intro'
          ? { ...section, content: 'See [#sec:findings].' }
          : section.id === 'results'
            ? { ...section, orderIndex: 0.5 }
            : section,
      ),
    });
    expect(moved.mainMarkdown).toContain('See Sect. 2.');
  });

  it('names the section where headings carry no number', () => {
    expect(withText('See [#sec:methods].', {}).text).toBe('See “Methods”.');
  });

  it('writes Section for journals without a form of their own', () => {
    expect(
      withText('See [#sec:methods].', { sectionNumbering: true }).text,
    ).toBe('See Section 2.');
  });
});

describe('figure references where a sentence starts', () => {
  const figures = [{ id: 'one', refKey: 'fig-one', assetKind: 'FIGURE' }];
  const textOf = (style: JournalStyle) => {
    const base = input({ style, figures });
    return buildManuscriptBundle({
      ...base,
      sections: [
        {
          ...base.sections[0],
          content: '[#fig-one] shows it, and [#fig-one] again. [#fig-one] too.',
        },
      ],
    }).mainMarkdown;
  };

  it("follows the journal's rule", () => {
    expect(textOf(COPERNICUS)).toContain(
      'Figure 1 shows it, and Fig. 1 again. Figure 1 too.',
    );
  });

  it('leaves other journals as they were', () => {
    expect(textOf({ crossRefFormat: 'Fig. {n}' })).toContain(
      'Fig. 1 shows it, and Fig. 1 again. Fig. 1 too.',
    );
  });
});

describe('isAtSentenceStart', () => {
  it.each([
    ['', true],
    ['One sentence. ', true],
    ['Was it? ', true],
    ['It was (mostly.) ', true],
    ['A paragraph.\n\n', true],
    ['- ', true],
    ['and ', false],
    ['see e.g. ', false],
    ['Smith et al. ', false],
    ['by A. ', false],
    ['one line\nand ', false],
    ['(', false],
    ['The end.', false],
  ])('%j → %s', (before, expected) => {
    expect(isAtSentenceStart(before)).toBe(expected);
  });
});
