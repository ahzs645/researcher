import { TextDecoder, TextEncoder } from 'node:util';

import { strFromU8, unzipSync } from 'fflate';

import {
  type BuildBundleInput,
  buildManuscriptBundle,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { exportManuscriptToDocxBlob } from '@/local-db/research/manuscript/manuscriptDocxExport';
import { exportManuscriptToHtml } from '@/local-db/research/manuscript/manuscriptHtmlExport';
import { buildJatsArticle } from '@/local-db/research/manuscript/manuscriptJatsExport';
import { validateSubmission } from '@/local-db/research/manuscript/manuscriptSubmission';
import { createSubmissionPackage } from '@/local-db/research/manuscript/manuscriptSubmissionPackage';

// The Word exporter fetches its fonts, which do not matter here.
Object.assign(globalThis, {
  TextDecoder,
  TextEncoder,
  fetch: async () => ({
    blob: async () => new Blob(['font']),
    arrayBuffer: async () => new ArrayBuffer(8),
  }),
});

// jsdom has no such method, and the Word exporter reads its fonts with it.
Blob.prototype.arrayBuffer = function () {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(this);
  });
};

const paper = (
  isOn: boolean,
  overrides: { text?: string } = {},
): BuildBundleInput => ({
  manuscript: {
    id: 'paper',
    name: 'Made-up filters',
    authorLine: 'A. Author',
    optionalGroups: JSON.stringify([{ key: 'aside', name: 'Set aside', isOn }]),
    namedValues: JSON.stringify([
      {
        name: 'tau_mean',
        source: { kind: 'TYPED', text: '-2.25' },
        format: { rounding: 'PLAIN' },
      },
    ]),
  },
  style: { name: 'Test profile', citationMode: 'NUMERIC' },
  sections: [
    {
      id: 'abstract',
      name: 'Abstract',
      sectionType: 'ABSTRACT',
      placement: 'FRONT_MATTER',
      content: 'The mean was {{tau_mean}} [@kept].',
      orderIndex: 0,
    },
    {
      id: 'results',
      name: 'Results',
      sectionType: 'RESULTS',
      content:
        overrides.text ??
        'See [#tab:kept]. [[option:aside/words]]REPLACED[[with]]SECRETWORDS in [#tab:off] of [@off].[[/option]]',
      orderIndex: 1,
    },
    {
      id: 'extra',
      name: 'SECRETSECTION',
      sectionType: 'DISCUSSION',
      content: 'SECRETBODY',
      optionalGroup: 'aside',
      orderIndex: 2,
    },
  ],
  figures: [
    {
      id: 'off',
      refKey: 'tab:off',
      assetKind: 'TABLE',
      name: 'Off',
      caption: 'SECRETCAPTION',
      tableData: '| SECRETCELL |\n| --- |\n| 1 |',
      optionalGroup: 'aside',
      orderIndex: 0,
    },
    {
      id: 'kept',
      refKey: 'tab:kept',
      assetKind: 'TABLE',
      name: 'Kept',
      caption: 'Kept with {{tau_mean}}',
      tableData: '| Tau |\n| --- |\n| {{tau_mean}} |',
      orderIndex: 1,
    },
  ],
  references: [
    {
      id: 'r1',
      citationKey: 'off',
      name: 'SECRETTITLE',
      authors: 'Off, A.',
      year: 2001,
      optionalGroup: 'aside',
    },
    {
      id: 'r2',
      citationKey: 'kept',
      name: 'Kept title',
      authors: 'Kept, A.',
      year: 2002,
    },
  ],
});

const readZip = async (blob: Blob) =>
  unzipSync(new Uint8Array(await blob.arrayBuffer()));

const FORMATS: [
  string,
  (bundle: ReturnType<typeof buildManuscriptBundle>) => Promise<string>,
][] = [
  ['HTML', async (bundle) => exportManuscriptToHtml(bundle)],
  ['JATS', async (bundle) => buildJatsArticle(bundle)],
  [
    'Word',
    async (bundle) =>
      Object.entries(await readZip(await exportManuscriptToDocxBlob(bundle)))
        .filter(([path]) => path.endsWith('.xml'))
        .map(([, bytes]) => strFromU8(bytes))
        .join('\n'),
  ],
];

describe('exports of a paper with numbers and an optional group', () => {
  it.each(FORMATS)('%s leaves out what is off', async (_name, print) => {
    const text = await print(buildManuscriptBundle(paper(false)));
    expect(text).not.toMatch(/SECRET|Set aside|aside\//);
    expect(text).toContain('REPLACED');
    expect(text).toContain('\u22122.25');
    expect(text).toContain('Table 1');
    expect(text).not.toContain('Table 2');
    expect(text).not.toMatch(/\{\{|\[\[/);
  });

  it.each(FORMATS)(
    '%s does not name a group, whatever points to what is off',
    async (_name, print) => {
      const bundle = buildManuscriptBundle(
        paper(false, { text: 'See [#tab:off] and [@off].' }),
      );
      expect(bundle.warnings.join()).toContain('Set aside');
      expect(await print(bundle)).not.toMatch(/SECRET|Set aside|switched off/);
    },
  );

  it.each(FORMATS)('%s prints what is on', async (_name, print) => {
    const text = await print(buildManuscriptBundle(paper(true)));
    for (const word of [
      'SECRETWORDS',
      'SECRETBODY',
      'SECRETCAPTION',
      'SECRETTITLE',
      'Table 2',
    ]) {
      expect(text).toContain(word);
    }
    expect(text).not.toContain('REPLACED');
    expect(text).not.toMatch(/\{\{|\[\[/);
  });

  it('makes a package that holds nothing of what is off', async () => {
    const input = paper(false);
    const result = await createSubmissionPackage(
      buildManuscriptBundle(input),
      { coverLetter: 'Its mean is {{tau_mean}}.' },
      { ...input, manuscript: { title: 'Made-up filters' } },
    );
    expect(result.includedFiles).not.toContain('research-paper.json');
    const files = await readZip(result.blob);
    const letter = strFromU8(
      unzipSync(files['cover-letter.docx'])['word/document.xml'],
    );
    expect(letter).toContain('\u22122.25');
    for (const [path, bytes] of Object.entries(files)) {
      const texts = path.endsWith('.docx')
        ? Object.values(unzipSync(bytes)).map((part) => strFromU8(part, true))
        : [strFromU8(bytes, true)];
      expect(texts.join('\n')).not.toMatch(/SECRET|Set aside/);
    }
  });

  it.each([
    ['an unknown number', 'It is {{nobody}}.', {}],
    ['a reference to what is off', 'See [#tab:off].', {}],
    ['an unknown group', '[[option:nobody/x]][[with]]x[[/option]]', {}],
    [
      'an unknown number in the cover letter',
      'Fine.',
      { coverLetter: '{{nobody}}' },
    ],
  ])('blocks a package for %s', async (_name, text, materials) => {
    const bundle = buildManuscriptBundle(paper(false, { text }));
    expect(validateSubmission(bundle, materials).ready).toBe(false);
    await expect(createSubmissionPackage(bundle, materials)).rejects.toThrow(
      'Submission package blocked',
    );
  });
});
