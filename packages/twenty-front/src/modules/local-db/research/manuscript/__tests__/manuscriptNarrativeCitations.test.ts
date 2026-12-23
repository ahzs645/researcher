import {
  buildManuscriptBundle,
  type BuildBundleInput,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { rewriteCitationKey } from '@/local-db/research/manuscript/manuscriptCitationKeyRewrite';
import {
  buildCitationContext,
  renderCitationsInText,
} from '@/local-db/research/manuscript/manuscriptCitations';
import { scanCitationTokens } from '@/local-db/research/manuscript/manuscriptCitationTokens';
import { prepareManuscriptBundleWithCsl } from '@/local-db/research/manuscript/manuscriptCslIntegration';
import { exportManuscriptToHtml } from '@/local-db/research/manuscript/manuscriptHtmlExport';
import { buildJatsArticle } from '@/local-db/research/manuscript/manuscriptJatsExport';
import { collectReferenceUsage } from '@/local-db/research/manuscript/manuscriptReferenceUsage';
import { type ReferenceLike } from '@/local-db/research/manuscript/manuscriptTypes';

const REFERENCES: ReferenceLike[] = [
  {
    id: 'r1',
    citationKey: 'Moss1984',
    name: 'Lichens',
    authors: 'Moss, A.; Reed, B.; Fern, C.',
    year: 1984,
  },
  {
    id: 'r2',
    citationKey: 'Birch1994',
    name: 'Bark',
    authors: 'Birch, D.; Alder, E.',
    year: 1994,
  },
  {
    id: 'r3',
    citationKey: 'Oak2016',
    name: 'Acorns',
    authors: 'Oak, F.',
    year: 2016,
  },
];
const byKey = new Map(
  REFERENCES.map((reference) => [reference.citationKey as string, reference]),
);

const bundleOf = (
  content: string,
  style: BuildBundleInput['style'],
  caption = '',
) =>
  buildManuscriptBundle({
    manuscript: { id: 'paper', name: 'A paper', authorLine: 'A. Author' },
    style,
    sections: [
      { id: 'intro', name: 'Introduction', placement: 'MAIN', content },
    ],
    figures: caption === '' ? [] : [{ id: 'figure', refKey: 'map', caption }],
    references: REFERENCES,
  });

const printed = async (content: string, citationStyleId: string) =>
  (await prepareManuscriptBundleWithCsl(bundleOf(content, { citationStyleId })))
    .mainMarkdown;

const TEXT =
  'As @Oak2016 and @Birch1994 found, @Moss1984 is right [@Birch1994; @Oak2016].';

describe('a citation that is part of the sentence', () => {
  it.each([
    ['a sentence’s end', 'See @Moss1984.', ['Moss1984']],
    ['a possessive', '@Moss1984’s and @Oak2016: yes', ['Moss1984', 'Oak2016']],
    [
      'parentheses and dashes',
      '(@Moss1984)—@Oak2016—',
      ['Moss1984', 'Oak2016'],
    ],
    ['a list', '@Moss1984, @Oak2016;', ['Moss1984', 'Oak2016']],
    ['a bracketed remark', '[as @Moss1984 says]', ['Moss1984']],
    ['money around it', '$5 by @Moss1984 or $6', ['Moss1984']],
    ['an address', 'mail oak@Moss1984 or a.b@Moss1984.org', []],
    ['a handle', 'Follow @mossfan and @Moss1984b.', []],
    ['a longer key', '@Moss1984-draft, @Moss1984:2', []],
    ['inline code', '`@Moss1984`', []],
    ['a code block', '```\n@Moss1984\n```', []],
    ['a web address', 'https://example.org/@Moss1984?u=@Oak2016', []],
    ['a link', '[text @Moss1984 here](https://example.org/@Oak2016)', []],
    ['maths', '$x @Moss1984$', []],
    ['a note', '<!-- ask @Moss1984 -->', []],
    ['an escape', '\\@Moss1984 and \\[@Oak2016]', []],
  ])('is told from other uses: %s', (_name, text, keys) => {
    expect(
      scanCitationTokens(text, byKey)
        .filter(({ items }) => items[0].isNarrative === true)
        .map(({ items }) => items[0].citationKey),
    ).toEqual(keys);
    // Without the references nothing outside brackets is a citation.
    expect(
      scanCitationTokens(text).filter(({ raw }) => raw.startsWith('@')),
    ).toEqual([]);
  });

  it.each([
    [
      'copernicus-publications',
      'As Oak (2016) and Birch and Alder (1994) found, Moss et al. (1984) is right (Birch and Alder, 1994; Oak, 2016).',
    ],
    [
      'apa',
      'As Oak (2016) and Birch and Alder (1994) found, Moss et al. (1984) is right (Birch & Alder, 1994; Oak, 2016).',
    ],
    [
      'ieee',
      'As Oak [1] and Birch and Alder [2] found, Moss et al. [3] is right [1], [2].',
    ],
    ['nature', 'As Oak¹ and Birch and Alder² found, Moss et al.³ is right'],
  ])('prints in the manner of %s', async (styleId, expected) => {
    expect(await printed(TEXT, styleId)).toContain(expected);
  });

  it.each([
    [
      'AUTHOR_DATE',
      'As Oak (2016) and Birch and Alder (1994) found, Moss et al. (1984) is right (Birch, 1994; Oak, 2016).',
    ],
    [
      'NUMERIC',
      'As Oak [1] and Birch and Alder [2] found, Moss et al. [3] is right [2, 1].',
    ],
    [
      'NUMERIC_SUPERSCRIPT',
      'As Oak¹ and Birch and Alder² found, Moss et al.³ is right ²,¹.',
    ],
  ])('prints without a style too: %s', (mode, expected) => {
    const { context } = buildCitationContext(
      ['Oak2016', 'Birch1994', 'Moss1984'],
      byKey,
      mode,
    );
    expect(renderCitationsInText(TEXT, context)).toBe(expected);
  });

  it('counts as cited, in the text and in a caption', () => {
    const bundle = bundleOf(
      'As @Oak2016 found.',
      { citationMode: 'AUTHOR_DATE' },
      'After @Moss1984.',
    );
    expect(bundle.printedReferenceKeys).toEqual(['Moss1984', 'Oak2016']);
    expect(bundle.uncitedReferenceKeys).toEqual(['Birch1994']);
    expect(bundle.numberedFigures[0].caption).toBe('After @Moss1984.');
    expect(bundle.fullMarkdown).toContain('After Moss et al. (1984).');
    const usage = collectReferenceUsage(
      [{ id: 'intro', content: 'As @Oak2016 found, @Oak2016.' }],
      [],
      REFERENCES,
    );
    expect(usage.get('Oak2016')?.count).toBe(2);
  });

  it('reaches HTML as a link and JATS as text', async () => {
    const bundle = bundleOf('As @Moss1984 found.', {
      citationStyleId: 'copernicus-publications',
    });
    expect(await exportManuscriptToHtml(bundle)).toMatch(
      /As <a class="citation"[^>]*>Moss et al\. \(1984\)<\/a> found\./,
    );
    const prepared = await prepareManuscriptBundleWithCsl(bundle);
    const xml = buildJatsArticle(prepared);
    expect(xml).toContain('As Moss et al. (1984) found.');
    expect(xml).toContain('Lichens');
    expect(xml).not.toContain('Acorns');
  });

  it('follows its reference to another key', () => {
    expect(
      rewriteCitationKey(
        'As @Moss1984, [@Moss1984] and moss@Moss1984.org; `@Moss1984`.',
        'Moss1984',
        'Moss1984a',
      ),
    ).toBe('As @Moss1984a, [@Moss1984a] and moss@Moss1984.org; `@Moss1984`.');
  });
});
