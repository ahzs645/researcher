import {
  listOptionalParts,
  previewGroupSwitch,
} from '@/local-db/research/optional-passages/describeOptionalGroups';
import {
  keepGroupPassages,
  planDissolveGroup,
} from '@/local-db/research/optional-passages/dissolveOptionalGroup';

const paper = {
  manuscript: {
    id: 'm',
    name: 'Paper',
    optionalGroups: JSON.stringify([
      { key: 'sulfate', name: 'Sulfate', isOn: true },
    ]),
  },
  sections: [
    {
      id: 's1',
      name: 'Results',
      sectionType: 'RESULTS',
      content:
        'Two words. [[option:sulfate/a]]Left out.[[with]]See [#fig:so4] and [@li2017].[[/option]]',
    },
    {
      id: 's2',
      name: 'Discussion',
      sectionType: 'DISCUSSION',
      content: 'As [#fig:so4] shows.',
    },
    {
      id: 's3',
      name: 'Sulfate methods',
      sectionType: 'METHODS',
      content: 'Three more words.',
      optionalGroup: 'sulfate',
    },
  ],
  figures: [
    { id: 'f1', refKey: 'fig:so4', name: 'Sulfate', optionalGroup: 'sulfate' },
  ],
  references: [{ id: 'r1', citationKey: 'li2017', optionalGroup: 'sulfate' }],
};

describe('what a group switches', () => {
  it('lists its passages, sections, figures and references', () => {
    expect(
      listOptionalParts(paper)
        .get('sulfate')
        ?.map(({ kind, name }) => `${kind} ${name}`),
    ).toEqual([
      'PASSAGE a',
      'SECTION Sulfate methods',
      'FIGURE Sulfate',
      'REFERENCE @li2017',
    ]);
  });

  it('previews the change, the reference left hanging included', () => {
    const preview = previewGroupSwitch(paper, {
      key: 'sulfate',
      name: 'Sulfate',
      isOn: true,
    });
    expect(preview.goes).toEqual([
      'Section “Sulfate methods”',
      '#fig:so4',
      '@li2017',
    ]);
    expect(preview.sections).toEqual([
      expect.objectContaining({ id: 's1', after: 'Two words. Left out.' }),
    ]);
    expect(preview.wordsAfter).toBeLessThan(preview.wordsBefore);
    expect(preview.problems.map(({ message }) => message)).toEqual([
      'Section "Discussion" points to #fig:so4, which is switched off with “Sulfate”',
    ]);
  });
});

describe('keeping a group for good', () => {
  it('leaves the words of its passages, also inside another passage', () => {
    expect(
      keepGroupPassages(
        '[[option:b/x]][[with]]A [[option:a/y]]no[[with]]yes[[/option]].[[/option]]',
        'a',
      ),
    ).toBe('[[option:b/x]][[with]]A yes.[[/option]]');
  });

  it('plans one change for each record that belonged to it', () => {
    const plan = planDissolveGroup(
      {
        ...paper,
        manuscript: {
          ...paper.manuscript,
          coverLetter:
            'Dear editor. [[option:sulfate/c]][[with]]More.[[/option]]',
          submissionExtras: JSON.stringify({
            amt: { SUMMARY: 'We [[option:sulfate/d]]a[[with]]b[[/option]].' },
          }),
        },
        replies: [
          {
            id: 'c1',
            replyText: 'Yes.[[option:sulfate/e]][[with]] Indeed.[[/option]]',
          },
        ],
      },
      'sulfate',
    );
    expect(plan.map(({ objectName, id }) => `${objectName} ${id}`)).toEqual([
      'manuscriptSection s1',
      'manuscriptSection s3',
      'figure f1',
      'reference r1',
      'reviewerComment c1',
      'manuscript m',
    ]);
    expect(plan.at(-2)?.values).toEqual({ replyText: 'Yes. Indeed.' });
    expect(plan.at(-1)?.values).toMatchObject({
      coverLetter: 'Dear editor. More.',
      submissionExtras: '{"amt":{"SUMMARY":"We b."}}',
    });
    expect(plan[0].values.content).toBe(
      'Two words. See [#fig:so4] and [@li2017].',
    );
  });
});
