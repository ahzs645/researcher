import { printSubmissionMaterials } from '@/local-db/research/paper-text/printSubmissionMaterials';
import { resolvePaperText } from '@/local-db/research/paper-text/resolvePaperText';

const { manuscript, paperText } = resolvePaperText({
  manuscript: {
    namedValues: JSON.stringify([
      { name: 'n', source: { kind: 'TYPED', text: '12' } },
    ]),
    optionalGroups: JSON.stringify([
      { key: 'aside', name: 'Set aside', isOn: false },
    ]),
  },
  sections: [],
  figures: [],
  references: [],
});

it('prints the answers for the journal at hand and leaves the others', () => {
  const PICTURE = 'data:image/png;base64,e3tufX0=';
  const { materials, problems } = printSubmissionMaterials(
    {
      coverLetter: 'All {{n}}, see [#fig:map].',
      submissionExtras: JSON.stringify({
        mine: {
          SUMMARY:
            '{{n}} sites, [#fig:map].[[option:aside/a]][[with]] Hidden.[[/option]]',
          PICTURE,
        },
        other: { SUMMARY: '{{gone}}' },
      }),
    },
    manuscript,
    paperText,
    { id: 'mine' },
    (text) => text.replace('[#fig:map]', 'Fig. 1'),
  );
  expect(problems).toEqual([]);
  expect(materials.coverLetter).toBe('All 12, see Fig. 1.');
  expect(JSON.parse(materials.submissionExtras)).toEqual({
    mine: { SUMMARY: '12 sites, Fig. 1.', PICTURE },
    other: { SUMMARY: '{{gone}}' },
  });
});

it('says which answer has a number that is not there', () => {
  const { problems } = printSubmissionMaterials(
    { submissionExtras: JSON.stringify({ mine: { SHORT_NOTE: '{{gone}}' } }) },
    manuscript,
    paperText,
    { id: 'mine' },
    (text) => text.replace('[#fig:map]', 'Fig. 1'),
  );
  expect(problems).toEqual([
    expect.objectContaining({
      severity: 'ERROR',
      message: expect.stringMatching(/short note.*gone/i),
    }),
  ]);
});
