import '@/local-db/research/word-review/__tests__/wordExportEnvironment';

import { strFromU8, unzipSync } from 'fflate';

import { datasetOf } from '@/local-db/research/linked-data/__tests__/linkedChartFixture';
import { type BuildBundleInput } from '@/local-db/research/manuscript/manuscriptAssembly';
import { COPERNICUS_PACKAGE } from '@/local-db/research/submission/copernicusPackage';
import { createJournalPackage } from '@/local-db/research/submission/createJournalPackage';
import {
  AI_DECLARATION_KEY,
  AI_USE_KEY,
  KEY_FIGURE_KEY,
  type PackageManuscript,
  SHORT_SUMMARY_KEY,
} from '@/local-db/research/submission/packageDetails';

import {
  answers,
  packageManuscript,
  paperInput,
  READY_ANSWERS,
  withSection,
} from './submissionFixture';

// What a journal gets of a paper with numbers and optional groups in every
// text that goes along. Whatever is off is called “secret” here, so that one
// search finds a leak wherever it is.

const STAGE = {
  ...COPERNICUS_PACKAGE.stages[0],
  files: [
    'MANUSCRIPT_DOCX' as const,
    'ABSTRACT_TEXT' as const,
    'SHORT_SUMMARY_TEXT' as const,
  ],
};

const PASSAGE = ' [[option:secret-group/a]]Plain[[with]]Secret[[/option]] end.';

const paper = (isOn: boolean): BuildBundleInput => {
  const base = paperInput();
  const texts: [string, string][] = [
    ['abstract', `We used {{n_filters}} filters.${PASSAGE}`],
    ['results', `As [#tab-one] says.\n\n[[asset:tab-one]]${PASSAGE}`],
    ['funding', `Grant {{grant}}.${PASSAGE}`],
  ];
  const input = texts.reduce(
    (current, [id, content]) => withSection(current, id, { content }),
    base,
  );
  return {
    ...input,
    manuscript: {
      ...input.manuscript,
      name: 'A paper with {{n_filters}} filters',
      namedValues: JSON.stringify([
        {
          name: 'n_filters',
          source: {
            kind: 'DATASET',
            datasetId: 'dataset-1',
            statistic: 'COUNT',
          },
          result: 3,
        },
        { name: 'grant', source: { kind: 'TYPED', text: 'Z-17' } },
      ]),
      optionalGroups: JSON.stringify([
        { key: 'secret-group', name: 'Secret group', isOn },
      ]),
    },
    // Competing interests come from the paper's own field.
    sections: [
      ...input.sections.filter(({ id }) => id !== 'conflicts'),
      {
        id: 'hidden',
        name: 'Secret section',
        content: 'Secret words with [#fig-hidden] and [@hidden2020].',
        optionalGroup: 'secret-group',
        placement: 'MAIN',
        orderIndex: 3,
      },
    ],
    figures: [
      ...input.figures,
      {
        ...input.figures[0],
        id: 'fig-hidden',
        refKey: 'fig-hidden',
        name: 'Secret figure',
        caption: 'Secret caption.',
        optionalGroup: 'secret-group',
        orderIndex: 9,
      },
    ],
    references: [
      ...input.references,
      {
        id: 'hidden',
        citationKey: 'hidden2020',
        name: 'Secret source',
        authors: 'Secret, S.',
        year: 2020,
        optionalGroup: 'secret-group',
      },
    ],
    datasets: [datasetOf('v\n1\n2\n3')],
  };
};

const manuscript = (extras: Record<string, string> = {}): PackageManuscript =>
  packageManuscript({
    competingInterests: `None about {{n_filters}} filters.${PASSAGE}`,
    submissionExtras: answers({
      ...READY_ANSWERS,
      [SHORT_SUMMARY_KEY]: `We looked at {{n_filters}} filters.${PASSAGE}`,
      ...extras,
    }),
  });

const make = async (
  isOn: boolean,
  own: PackageManuscript = manuscript(),
  coverLetter = `All {{n_filters}} filters.${PASSAGE}`,
) => {
  const made = await createJournalPackage({
    input: paper(isOn),
    manuscript: own,
    materials: { coverLetter },
    definition: COPERNICUS_PACKAGE,
    stage: STAGE,
  });
  const errors = made.readiness.checks
    .filter(({ severity }) => severity === 'ERROR')
    .map(({ label, detail }) => `${label}: ${detail}`);
  const texts = Object.fromEntries(
    made.files.map(({ name, bytes }) => [
      name,
      name.endsWith('.docx')
        ? Object.values(unzipSync(bytes))
            .map((part) => strFromU8(part))
            .join('\n')
        : strFromU8(bytes),
    ]),
  );
  return { made, errors, texts };
};

describe('the files for a journal', () => {
  it('print the numbers and say nothing of a group that is off', async () => {
    const { errors, texts, made } = await make(false);
    expect(errors).toEqual([]);
    const all = Object.entries(texts);
    expect(all.map(([name]) => name)).toEqual([
      'a-paper-with-3-filters-manuscript.docx',
      'abstract.txt',
      'short-summary.txt',
      'checklist-for-you.txt',
    ]);
    for (const [name, text] of all) {
      expect([name, /secret|\[\[|\{\{/i.exec(text)?.[0]]).toEqual([
        name,
        undefined,
      ]);
    }
    expect(texts['abstract.txt']).toBe('We used 3 filters. Plain end.');
    expect(texts['short-summary.txt']).toBe(
      'We looked at 3 filters. Plain end.',
    );
    const word = texts['a-paper-with-3-filters-manuscript.docx'].replace(
      /<[^>]+>/g,
      '',
    );
    expect(word).toContain('Grant Z-17. Plain end.');
    expect(word).toContain('None about 3 filters. Plain end.');
    expect(JSON.stringify(made.readiness)).not.toContain('{{');
  });

  it('print the group once it is on', async () => {
    const { errors, texts } = await make(true);
    expect(errors).toEqual([]);
    expect(texts['abstract.txt']).toBe('We used 3 filters. Secret end.');
    expect(
      texts['a-paper-with-3-filters-manuscript.docx'].replace(/<[^>]+>/g, ''),
    ).toContain('Secret words with');
  });

  it('are not made while a text that goes along has no number', async () => {
    const { made, errors } = await make(
      false,
      manuscript({ [SHORT_SUMMARY_KEY]: 'We used {{gone}}.' }),
      'See {{lost}}.',
    );
    expect(made.blob).toBeNull();
    expect(errors.join('\n')).toMatch(/short summary.*gone/);
    expect(errors.join('\n')).toMatch(/cover letter.*lost/);
  });

  it('take a statement that is off for missing', async () => {
    const input = paper(false);
    const made = await createJournalPackage({
      input: withSection(input, 'data', { optionalGroup: 'secret-group' }),
      manuscript: manuscript(),
      materials: {},
      definition: COPERNICUS_PACKAGE,
      stage: STAGE,
    });
    expect(made.blob).toBeNull();
    expect(made.readiness.checks).toContainEqual(
      expect.objectContaining({
        label: 'Data availability',
        severity: 'ERROR',
      }),
    );
  });

  it('find a declaration in the paper by its printed words', async () => {
    const declaration = 'We used a tool on {{n_filters}} filters.';
    const declared = manuscript({
      [AI_USE_KEY]: 'DECLARED',
      [AI_DECLARATION_KEY]: declaration,
    });
    expect((await make(false, declared)).errors.join()).toContain(
      'not in the paper yet',
    );
    const made = await createJournalPackage({
      input: withSection(paper(false), 'intro', {
        content: `Known since [@alpha2020]. ${declaration}\n\n[[asset:fig-one]]`,
      }),
      manuscript: declared,
      materials: {},
      definition: COPERNICUS_PACKAGE,
      stage: STAGE,
    });
    expect(made.readiness.checks).toContainEqual(
      expect.objectContaining({ id: 'ai-use', severity: 'READY' }),
    );
  });

  it('ask for another key figure when the chosen one is off', async () => {
    const accepted = COPERNICUS_PACKAGE.stages.find(
      ({ id }) => id === 'ACCEPTED',
    );
    if (accepted === undefined) throw new Error('no such stage');
    const made = await createJournalPackage({
      input: paper(false),
      manuscript: manuscript({ [KEY_FIGURE_KEY]: 'fig-hidden' }),
      materials: {},
      definition: COPERNICUS_PACKAGE,
      stage: accepted,
    });
    expect(
      made.readiness.checks.find(({ id }) => id === 'key-figure')?.detail,
    ).toMatch(/switched off/);
  });
});
