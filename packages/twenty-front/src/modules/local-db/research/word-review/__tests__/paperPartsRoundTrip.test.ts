import './wordExportEnvironment';

import { readWordReview } from 'document-kit/word-review';
import { strFromU8, unzipSync } from 'fflate';

import {
  type BuildBundleInput,
  buildManuscriptBundle,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { exportManuscriptToDocxBlob } from '@/local-db/research/manuscript/manuscriptDocxExport';
import { anchorAt } from '@/local-db/research/word-review/comments/commentAnchors';
import { type CommentRecord } from '@/local-db/research/word-review/comments/commentFields';
import { splitHiddenComments } from '@/local-db/research/word-review/comments/exportComments';
import { buildReviewItems } from '@/local-db/research/word-review/reviewItems';
import { editableText } from '@/local-db/research/word-review/reviewMerge';
import { applySplices } from '@/local-db/research/word-review/sourceSplices';
import { markWordFile } from '@/local-db/research/word-review/wordReviewExport';
import { type ReviewItem } from '@/local-db/research/word-review/wordReviewTypes';

import { editFile, type SentPaper } from './wordReviewFixture';

// The whole way with the real exporter: a paper with numbers, optional groups
// and section references goes out to Word, is edited there and comes back.

const RESULTS = [
  'The slope was {{slope}} in [#tab:kept], see [#sec:methods].',
  'Opening words. [[option:aside/note]]Plain wording here.[[with]]Hidden wording there.[[/option]] Closing words.',
  '[[option:aside/long]][[with]]\n\nHidden paragraph one.\n\nHidden paragraph two.\n\n[[/option]]',
  '[[asset:tab:off]]',
  'Last words of the results.',
].join('\n\n');

const METHODS =
  'We filtered [[option:aside/twice]]once[[with]]twice[[/option]] and waited.';

const paper = (isOn: boolean): BuildBundleInput => ({
  manuscript: {
    id: 'paper',
    name: 'Made-up filters',
    authorLine: 'A. Author',
    optionalGroups: JSON.stringify([{ key: 'aside', name: 'Set aside', isOn }]),
    namedValues: JSON.stringify([
      {
        name: 'slope',
        source: { kind: 'TYPED', text: '7.25' },
        format: { rounding: 'PLAIN' },
      },
    ]),
  },
  style: {
    name: 'Test profile',
    citationMode: 'NUMERIC',
    sectionNumbering: true,
  },
  sections: [
    { id: 'methods', name: 'Methods', content: METHODS, orderIndex: 0 },
    { id: 'results', name: 'Results', content: RESULTS, orderIndex: 1 },
    {
      id: 'extra',
      name: 'Hidden section',
      content: 'Hidden section words.',
      optionalGroup: 'aside',
      orderIndex: 2,
    },
  ],
  figures: [
    {
      id: 'kept',
      refKey: 'tab:kept',
      assetKind: 'TABLE',
      name: 'Kept',
      caption: 'Slopes, {{slope}} among them',
      tableData: '| Slope |\n| --- |\n| {{slope}} |',
      sectionId: 'methods',
      orderIndex: 0,
    },
    {
      id: 'off',
      refKey: 'tab:off',
      assetKind: 'TABLE',
      name: 'Off',
      caption: 'Hidden caption',
      tableData: '| Hidden cell |\n| --- |\n| 1 |',
      optionalGroup: 'aside',
      orderIndex: 1,
    },
  ],
  references: [],
});

const RESULTS_KEY = 'manuscriptSection/results/content';

const send = async (isOn: boolean): Promise<SentPaper> => {
  const bundle = buildManuscriptBundle(paper(isOn));
  const { file, sentCopy } = await markWordFile({
    file: await exportManuscriptToDocxBlob(bundle),
    bundle,
    fileName: 'paper.docx',
  });
  return { file: new Uint8Array(await file.arrayBuffer()), sentCopy };
};

const bringBack = (
  { file, sentCopy }: SentPaper,
  edits: [string, string][] = [],
): ReviewItem[] =>
  buildReviewItems(readWordReview(editFile(file, edits)), sentCopy);

const applied = (
  { sentCopy }: SentPaper,
  items: ReviewItem[],
  key = RESULTS_KEY,
) =>
  applySplices(
    sentCopy.sources[key],
    items.flatMap(({ splices }) =>
      splices.filter((splice) => splice.key === key),
    ),
  );

const paragraphOf = ({ file }: SentPaper, text: string): string => {
  const xml = strFromU8(unzipSync(file)['word/document.xml']);
  const paragraph = xml
    .match(/<w:p>(?:(?!<w:p[ >]).)*?<\/w:p>|<w:p (?:(?!<w:p[ >]).)*?<\/w:p>/gs)
    ?.find((candidate) => candidate.includes(text));
  if (paragraph === undefined) throw new Error(`No paragraph holds ${text}`);
  return paragraph;
};

const withoutParagraph = (sent: SentPaper, text: string): ReviewItem[] =>
  bringBack(sent, [[paragraphOf(sent, text), '']]);

let off: SentPaper;
let on: SentPaper;
beforeAll(async () => {
  off = await send(false);
  on = await send(true);
});

describe('a Word file made with a group off', () => {
  it('keeps the stored text beside what was printed', () => {
    expect(off.sentCopy.sources[RESULTS_KEY]).toBe(RESULTS);
    const document = strFromU8(unzipSync(off.file)['word/document.xml']);
    expect(document).toContain('Plain wording here.');
    expect(document).not.toMatch(/Hidden|\[\[|\{\{/);
    // Every printed paragraph of a section was found in its stored text.
    const sourced = off.sentCopy.paragraphs.filter(({ source }) =>
      source?.key.startsWith('manuscriptSection/'),
    );
    expect(sourced.map(({ text }) => text)).toEqual([
      '1. Methods',
      'We filtered once and waited.',
      '2. Results',
      'The slope was 7.25 in Table 1, see Section 1.',
      'Opening words. Plain wording here. Closing words.',
      'Last words of the results.',
    ]);
  });

  it('does not take what was off for deleted', () => {
    expect(bringBack(off)).toEqual([]);
  });

  it('changes only the wording that was printed', () => {
    const items = bringBack(off, [['Plain wording here', 'Plain words here']]);
    expect(items).toMatchObject([
      { kind: 'REPLACED', detail: expect.stringContaining('“aside/note”') },
    ]);
    expect(items[0].caution).toBeUndefined();
    expect(applied(off, items)).toBe(
      RESULTS.replace('Plain wording here', 'Plain words here'),
    );
  });

  it('keeps the other wording when the printed one is deleted with its paragraph', () => {
    const items = withoutParagraph(off, 'Plain wording here');
    expect(items).toMatchObject([
      { kind: 'PARAGRAPH_DELETED', caution: { kind: 'OPTIONAL' } },
    ]);
    const text = applied(off, items);
    expect(text).toContain(
      '[[option:aside/note]][[with]]Hidden wording there.[[/option]]',
    );
    expect(text).not.toContain('Opening words');
    expect(text).not.toContain('Closing words');
  });

  it('keeps the hidden marks in a sentence that is written again', () => {
    const items = bringBack(off, [
      [
        'Opening words. Plain wording here. Closing words.',
        'Something else altogether, written from scratch.',
      ],
    ]);
    const text = applied(off, items);
    for (const mark of [
      '[[option:aside/note]]',
      '[[with]]Hidden wording there.[[/option]]',
      'Hidden paragraph two.',
      '[[asset:tab:off]]',
    ]) {
      expect(text).toContain(mark);
    }
    // Its marks cannot be typed over by accident either.
    for (const item of items) {
      const editable = editableText(item, off.sentCopy.sources);
      expect(editable ?? '').not.toContain('[[');
    }
  });

  it('puts a new paragraph where it prints with the group on or off', () => {
    const closing = paragraphOf(off, 'Closing words.');
    const items = bringBack(off, [
      [closing, `${closing}<w:p><w:r><w:t>A new paragraph.</w:t></w:r></w:p>`],
    ]);
    expect(items).toMatchObject([{ kind: 'PARAGRAPH_ADDED' }]);
    const text = applied(off, items);
    expect(text.indexOf('A new paragraph.')).toBeLessThan(
      text.indexOf('[[option:aside/long]]'),
    );
  });
});

describe('a paragraph moved in the file', () => {
  it('leaves one with an optional passage for the author to move', () => {
    const passage = paragraphOf(off, 'Plain wording here');
    const last = paragraphOf(off, 'Last words of the results');
    const [marked, plain] = [passage, last];
    const items = bringBack(off, [
      [marked, ''],
      [plain, `${plain}${marked}`],
    ]);
    expect(items).toMatchObject([
      {
        kind: 'UNPLACED',
        splices: [],
        detail: expect.stringContaining('“aside/note”'),
      },
    ]);
  });
});

describe('a Word file made with a group on', () => {
  it('finds every printed paragraph and reads nothing as changed', () => {
    const texts = on.sentCopy.paragraphs.flatMap(({ text, source }) =>
      source?.key === RESULTS_KEY ? [text] : [],
    );
    expect(texts).toEqual([
      'The slope was 7.25 in Table 1, see Section 1.',
      'Opening words. Hidden wording there. Closing words.',
      'Hidden paragraph one.',
      'Hidden paragraph two.',
      'Last words of the results.',
    ]);
    expect(bringBack(on)).toEqual([]);
  });

  it('keeps the wording for when the group is off', () => {
    const items = bringBack(on, [
      ['Hidden wording there', 'Hidden words there'],
    ]);
    expect(applied(on, items)).toBe(
      RESULTS.replace('Hidden wording there', 'Hidden words there'),
    );
  });

  it('leaves the marks of a passage whose only paragraph is deleted', () => {
    const items = withoutParagraph(on, 'Hidden paragraph two');
    const text = applied(on, items);
    expect(text).not.toContain('Hidden paragraph two');
    expect(text).toContain('Hidden paragraph one.');
    expect(text).toContain('[[/option]]\n\n[[asset:tab:off]]');
  });
});

describe('comments on what is off', () => {
  const about = (
    id: string,
    words: string,
    recordId: string,
    text: string,
  ): CommentRecord => {
    const start = text.indexOf(words);
    return {
      id,
      createdAt: '2026-03-01T01:00:00.000Z',
      manuscriptId: 'paper',
      body: `About ${words}`,
      ...anchorAt(
        { objectName: 'manuscriptSection', recordId, field: 'content' },
        text,
        { start, end: start + words.length },
      ),
    };
  };
  const comments = [
    about('1', 'Opening words', 'results', RESULTS),
    about('2', 'Hidden wording', 'results', RESULTS),
    about('3', 'section words', 'extra', 'Hidden section words.'),
    { ...about('4', 'Opening', 'results', RESULTS), parentCommentId: '2' },
  ];
  const idsIn = ({ sentCopy }: SentPaper, switchedOffIds: string[]) =>
    splitHiddenComments(comments, sentCopy, new Set(switchedOffIds)).shown.map(
      ({ id }) => id,
    );

  it('stay out of the file until the group is on', () => {
    expect(idsIn(off, ['extra', 'off'])).toEqual(['1']);
    expect(idsIn(on, [])).toEqual(['1', '2', '3', '4']);
  });
});

describe('numbers of the paper', () => {
  // Another number in the paragraph that holds this text.
  const typedOver = (text: string, to: string): [string, string] => {
    const paragraph = paragraphOf(off, text);
    return [paragraph, paragraph.replace('>7.25<', () => `>${to}<`)];
  };

  it('names the number a co-author typed over and leaves it', () => {
    const items = bringBack(off, [typedOver('The slope was', '7.31')]);
    expect(items).toMatchObject([
      {
        splices: [],
        caution: { kind: 'VALUE', valueName: 'slope', token: '{{slope}}' },
        detail: expect.stringMatching(/“7\.25” to “7\.31”.*“slope”.*Data/),
      },
    ]);
    expect(applied(off, items)).toBe(RESULTS);
  });

  it.each(['8.15', '17.256', '0.25', '72.5', '−7.25', '3'])(
    'says %s when that is what was typed',
    (typed) => {
      const items = bringBack(off, [typedOver('The slope was', typed)]);
      expect(items).toHaveLength(1);
      expect(items[0].splices).toEqual([]);
      expect(items[0].detail).toContain(`“7.25” to “${typed}”`);
    },
  );

  it('reads digits that were tracked one by one as one number', () => {
    const tracked = (kind: 'del' | 'ins', words: string) =>
      `<w:${kind} w:id="9${words.length}" w:author="B" w:date="2026-01-01T00:00:00Z"><w:r><w:${kind === 'del' ? 'delText' : 't'}>${words}</w:${kind === 'del' ? 'delText' : 't'}></w:r></w:${kind}>`;
    const run = (words: string) => `<w:r><w:t>${words}</w:t></w:r>`;
    const paragraph = paragraphOf(off, 'The slope was');
    const number = /<w:r>(?:(?!<w:r>).)*>7\.25<.*?<\/w:r>/s.exec(
      paragraph,
    )?.[0];
    if (number === undefined) throw new Error('No number in the file.');
    for (const [edited, typed] of [
      [
        `${tracked('del', '7')}${tracked('ins', '8')}${run('.')}${tracked('del', '2')}${tracked('ins', '1')}${run('5')}`,
        '8.15',
      ],
      [`${tracked('ins', '1')}${run('7.25')}`, '17.25'],
      [`${run('7.2')}${tracked('del', '5')}`, '7.2'],
    ]) {
      const items = bringBack(off, [
        [paragraph, paragraph.replace(number, () => edited)],
      ]);
      expect(items).toMatchObject([
        {
          author: 'B',
          splices: [],
          caution: { kind: 'VALUE', valueName: 'slope' },
          detail: expect.stringContaining(`“7.25” to “${typed}”`),
        },
      ]);
    }
  });

  it('keeps the number in a sentence that changes around it', () => {
    const items = bringBack(off, [
      ['The slope was ', 'The fitted slope came to '],
    ]);
    expect(applied(off, items)).toContain(
      'The fitted slope came to {{slope}} in [#tab:kept]',
    );
  });

  it('names it in a caption and in a table', () => {
    expect(bringBack(off, [typedOver('Slopes, ', '8')])).toMatchObject([
      { splices: [], caution: { kind: 'VALUE', valueName: 'slope' } },
    ]);
    const xml = strFromU8(unzipSync(off.file)['word/document.xml']);
    const table = /<w:tbl>.*?<\/w:tbl>/s.exec(xml)?.[0] ?? '';
    expect(
      bringBack(off, [[table, table.replace('>7.25<', '>8<')]]),
    ).toMatchObject([
      { splices: [], caution: { kind: 'VALUE', valueName: 'slope' } },
    ]);
  });

  it('does not write over the numbers inside an equation', async () => {
    const input = paper(false);
    const bundle = buildManuscriptBundle({
      ...input,
      sections: [
        {
          id: 'results',
          name: 'Results',
          content: 'So $y = {{slope}} x$ holds.',
        },
      ],
      figures: [],
    });
    const { file, sentCopy } = await markWordFile({
      file: await exportManuscriptToDocxBlob(bundle),
      bundle,
      fileName: 'paper.docx',
    });
    const sent = { file: new Uint8Array(await file.arrayBuffer()), sentCopy };
    const items = bringBack(sent, [['>y<', '>z<']]);
    expect(items).toMatchObject([
      {
        splices: [],
        caution: { kind: 'VALUE', valueName: 'slope' },
        detail: expect.stringContaining('“slope”'),
      },
    ]);
  });
});
