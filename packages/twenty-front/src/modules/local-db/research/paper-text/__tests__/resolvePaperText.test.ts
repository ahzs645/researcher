import { datasetOf } from '@/local-db/research/linked-data/__tests__/linkedChartFixture';
import {
  type BuildBundleInput,
  buildManuscriptBundle,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  createPaperTextContext,
  resolvePaperText,
  resolveSectionText,
} from '@/local-db/research/paper-text/resolvePaperText';

const namedValues = JSON.stringify([
  {
    name: 'n_filters',
    source: { kind: 'DATASET', datasetId: 'dataset-1', statistic: 'COUNT' },
    result: 3,
  },
  { name: 'tau', source: { kind: 'TYPED', text: '-2.25' } },
  { name: 'twice', source: { kind: 'FORMULA', expression: 'tau * 2' } },
  { name: 'broken', source: { kind: 'FORMULA', expression: 'missing + 1' } },
]);

const groups = (isOn: boolean) =>
  JSON.stringify([{ key: 'aeth', name: 'Aethalometer', isOn }]);

const paper = (
  content: string,
  overrides: Partial<BuildBundleInput> = {},
  isOn = false,
): BuildBundleInput => ({
  manuscript: {
    id: 'm',
    name: 'Paper',
    namedValues,
    optionalGroups: groups(isOn),
  },
  sections: [
    {
      id: 's1',
      name: 'Results',
      sectionType: 'RESULTS',
      content,
      orderIndex: 1,
    },
  ],
  figures: [],
  references: [],
  style: {},
  datasets: [datasetOf('v\n1\n2\n3')],
  ...overrides,
});

const contextOf = (input: BuildBundleInput) => createPaperTextContext(input);

describe('resolveSectionText', () => {
  const resolve = (text: string) =>
    resolveSectionText(text, contextOf(paper('')), 'Section "Results"');

  it('fills numbers in, in text and in formulas', () => {
    expect(resolve('From {{n_filters}} filters, {{ tau }}.').text).toBe(
      'From 3 filters, \u22122.25.',
    );
    expect(resolve('$\\tau = {{tau}}$ and $x^{{n}}$').text).toBe(
      '$\\tau = {-2.25}$ and $x^{{n}}$',
    );
  });

  it('leaves code, escapes and notes as they are typed', () => {
    const text = '`{{tau}}` \\{{tau}} <!-- {{nobody}} -->';
    expect(resolve(text)).toEqual({ text, usedValueNames: [], problems: [] });
  });

  it('never prints a name as if it were a number', () => {
    const { text, problems } = resolve('It is {{nobody}} or {{broken}}.');
    expect(text).toBe('It is [no value: nobody] or [no value: broken].');
    expect(problems.map(({ severity }) => severity)).toEqual([
      'ERROR',
      'ERROR',
    ]);
    expect(problems[0].message).toContain('no number of that name');
    expect(problems[1].message).toContain('no number called “missing”');
  });
});

describe('resolvePaperText', () => {
  it('changes nothing when it runs again', () => {
    const once = resolvePaperText(paper('{{tau}}'));
    expect(resolvePaperText({ ...once, style: { name: 'AMT' } }).sections).toBe(
      once.sections,
    );
  });

  it('fills numbers in captions, tables and the abstract', () => {
    const bundle = buildManuscriptBundle(
      paper('Text', {
        sections: [
          {
            id: 'abstract',
            name: 'Abstract',
            sectionType: 'ABSTRACT',
            placement: 'FRONT_MATTER',
            content: 'We used {{n_filters}} filters.',
          },
        ],
        figures: [
          {
            id: 'f1',
            refKey: 'tab-1',
            assetKind: 'TABLE',
            caption: 'All {{n_filters}} filters',
            tableData: '| a |\n| --- |\n| {{twice}} |',
          },
        ],
      }),
    );
    expect(bundle.metadata.abstract).toBe('We used 3 filters.');
    expect(bundle.fullMarkdown).toContain('All 3 filters');
    expect(bundle.fullMarkdown).toContain('| \u22124.5 |');
    expect(bundle.warnings).toEqual([]);
    expect(bundle.paperText.usedValueNames).toEqual([
      'n_filters',
      'twice',
      'tau',
    ]);
  });

  it('warns about a number that no longer follows from its data', () => {
    const { warnings, fullMarkdown } = buildManuscriptBundle(
      paper('{{n_filters}} filters', { datasets: [datasetOf('v\n1')] }),
    );
    expect(fullMarkdown).toContain('3 filters');
    expect(warnings).toEqual([
      expect.stringContaining(
        'prints 3 for {{n_filters}}, which is out of date',
      ),
    ]);
  });

  describe('with a group', () => {
    const parts = (isOn: boolean) =>
      paper(
        'See [#fig-b] and [@kept2020].[[option:aeth/x]][[with]] Also [#fig-a] and [@off2020], {{nobody}}.[[/option]]',
        {
          figures: [
            {
              id: 'a',
              name: 'A',
              refKey: 'fig-a',
              assetKind: 'FIGURE',
              orderIndex: 0,
              imageUrl: 'https://example.org/a.png',
              optionalGroup: 'aeth',
            },
            {
              id: 'b',
              name: 'B',
              refKey: 'fig-b',
              assetKind: 'FIGURE',
              orderIndex: 1,
              imageUrl: 'https://example.org/b.png',
            },
            {
              id: 'c',
              name: 'C',
              refKey: 'fig-c',
              assetKind: 'FIGURE',
              orderIndex: 2,
              imageUrl: 'https://example.org/c.png',
              sectionId: 's2',
            },
          ],
          references: [
            { id: 'r1', name: 'Kept', citationKey: 'kept2020', year: 2020 },
            {
              id: 'r2',
              name: 'Off',
              citationKey: 'off2020',
              year: 2020,
              optionalGroup: 'aeth',
            },
          ],
          sections: [
            ...paper(
              'See [#fig-b] and [@kept2020].[[option:aeth/x]][[with]] Also [#fig-a] and [@off2020].[[/option]]',
            ).sections,
            {
              id: 's2',
              name: 'Aethalometer',
              content: 'Its own section, {{nobody}}.',
              orderIndex: 2,
              optionalGroup: 'aeth',
            },
          ],
        },
        isOn,
      );

    it('numbers, cites, counts and checks without what is off', () => {
      const off = buildManuscriptBundle(parts(false));
      expect(off.numberedFigures.map(({ label }) => label)).toEqual([
        'Figure 1',
      ]);
      expect(off.fullMarkdown).toContain('See Figure 1');
      expect(off.fullMarkdown).not.toContain('Aethalometer');
      expect(off.citedKeys).toEqual(['kept2020']);
      expect(off.cslJson).toHaveLength(1);
      expect(off.warnings).toEqual([]);
      expect(off.stats).toMatchObject({ sectionCount: 1, figureCount: 1 });
      expect(off.paperText.switchedOffGroups).toEqual([
        { key: 'aeth', name: 'Aethalometer' },
      ]);
      expect(off.paperText.switchedOffParts.map(({ name }) => name)).toEqual([
        'Aethalometer',
        'A',
        'C',
        'Off',
      ]);

      const on = buildManuscriptBundle(parts(true));
      expect(on.fullMarkdown).toContain('See Figure 2');
      expect(on.fullMarkdown).toContain('Also Figure 1');
      expect(on.citedKeys).toEqual(['kept2020', 'off2020']);
      expect(on.warnings).toEqual([expect.stringContaining('uses {{nobody}}')]);
      expect(on.paperText.switchedOffGroups).toEqual([]);
    });

    it('reports text that still points at what is off', () => {
      const input = parts(false);
      const { warnings } = buildManuscriptBundle({
        ...input,
        sections: [
          {
            id: 's1',
            name: 'Results',
            content: 'As [#fig:fig-a] shows [@off2020]. [[asset:fig-a]]',
          },
        ],
      });
      expect(warnings).toEqual([
        'Section "Results" points to #fig:fig-a, which is switched off with “Aethalometer”',
        'Section "Results" cites @off2020, which is switched off with “Aethalometer”',
      ]);
    });
  });
});

describe('references to a section', () => {
  const linked = (isOn: boolean, content: string): BuildBundleInput => ({
    ...paper(content, {}, isOn),
    sections: [
      { id: 's1', name: 'Results', content, orderIndex: 1 },
      {
        id: 's2',
        name: 'Second instrument',
        refKey: 'second',
        content: 'Words.',
        optionalGroup: 'aeth',
        orderIndex: 2,
      },
      {
        id: 's3',
        name: 'Discussion',
        content:
          'All of it.\n\n[[option:aeth/part]][[with]]\n\n### Side by side\n\nMore.\n\n[[/option]]',
        orderIndex: 3,
      },
    ],
    style: { sectionNumbering: true },
  });
  const TEXT = 'See [#sec:second], [#sec:side-by-side] and [#sec:discussion].';

  it('are errors that name the group while what they point at is off', () => {
    const { warnings, paperText } = buildManuscriptBundle(linked(false, TEXT));
    expect(paperText.problems).toEqual([
      expect.objectContaining({
        severity: 'ERROR',
        message:
          'Section "Results" points to #sec:second, which is switched off with “Aethalometer”',
      }),
      expect.objectContaining({
        severity: 'ERROR',
        message:
          'Section "Results" points to #sec:side-by-side, which is switched off',
      }),
    ]);
    // Said once, not again as an unknown section.
    expect(warnings).toHaveLength(2);
  });

  it('print the numbers the sections have with the group on or off', () => {
    const on = buildManuscriptBundle(linked(true, TEXT));
    expect(on.warnings).toEqual([]);
    expect(on.fullMarkdown).toContain(
      'See Section 2, Section 3.1 and Section 3.',
    );
    const off = buildManuscriptBundle(linked(false, 'See [#sec:discussion].'));
    expect(off.warnings).toEqual([]);
    expect(off.fullMarkdown).toContain('See Section 2.');
  });

  it('are left unknown when no group would bring them back', () => {
    const { warnings } = buildManuscriptBundle(
      linked(false, 'See [#sec:nowhere].'),
    );
    expect(warnings).toEqual([
      'Section "Results" references unknown section [#sec:nowhere]',
    ]);
  });
});
