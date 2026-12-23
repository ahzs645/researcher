/** @jest-environment node */
import { readWordReview } from 'document-kit/word-review';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import { buildReviewItems } from '@/local-db/research/word-review/reviewItems';

import {
  applied,
  deleted,
  editFile,
  inserted,
  INTRODUCTION,
  METHODS,
  paragraphXml,
  reviewOf,
  run,
  sendPaper,
  type SentPaper,
  withComments,
} from './wordReviewFixture';

const METHODS_KEY = 'manuscriptSection/methods/content';
const SAMPLES = run('Samples stayed cold. They were filtered twice.');
let sent: SentPaper;
beforeAll(async () => {
  sent = await sendPaper();
});

const withoutMarks = (file: Uint8Array): Uint8Array => {
  const parts = unzipSync(file);
  const xml = strFromU8(parts['word/document.xml']);
  return zipSync({
    ...parts,
    'word/document.xml': strToU8(xml.replace(/<w:bookmark[^>]*>/g, '')),
  });
};

describe('a file that lost its marks', () => {
  it('still finds nothing when nothing was changed', () => {
    expect(reviewOf(sent, withoutMarks(sent.file))).toEqual([]);
  });

  it('places the edits by the words', () => {
    const items = reviewOf(
      sent,
      editFile(withoutMarks(sent.file), [
        ['Cities add', 'Towns add'],
        ['South', 'Southern'],
      ]),
    );
    expect(items.map(({ kind, key }) => [kind, key])).toEqual([
      ['REPLACED', 'manuscriptSection/intro/content'],
      ['REPLACED', 'figure/zinc-id/tableData'],
    ]);
  });
});

describe('paragraphs that changed places', () => {
  it('sees a paragraph moved without tracking as a move', () => {
    const first = paragraphXml(sent.file, 'Snow holds ');
    const second = paragraphXml(sent.file, 'The mean was ');
    const items = reviewOf(
      sent,
      editFile(sent.file, [
        [second, ''],
        [first, second + first],
      ]),
    );
    expect(items).toMatchObject([{ kind: 'MOVED', isTracked: false }]);
    const [opening, mean, list] = INTRODUCTION.split('\n\n');
    expect(applied(sent, items)).toBe([mean, opening, list].join('\n\n'));
  });

  it('joins two paragraphs of one section', () => {
    const second = paragraphXml(sent.file, 'The mean was ');
    const first = paragraphXml(sent.file, 'Snow holds ');
    const items = reviewOf(
      sent,
      editFile(sent.file, [
        [first, first.replace(/<\/w:p>$/, '')],
        [second, second.replace(/^<w:p[^>]*>/, run(' '))],
      ]),
    );
    expect(applied(sent, items)).toBe(
      INTRODUCTION.replace('each year.\n\nThe mean', 'each year. The mean'),
    );
  });
});

describe('what the paper has no place for', () => {
  it('lists a new table row', () => {
    const items = reviewOf(
      sent,
      editFile(sent.file, [
        [
          '</w:tbl>',
          `<w:tr><w:tc><w:p>${run('East')}</w:p></w:tc><w:tc><w:p>${run('5')}</w:p></w:tc></w:tr></w:tbl>`,
        ],
      ]),
    );
    expect(items.map(({ kind, added }) => [kind, added])).toEqual([
      ['UNPLACED', 'East'],
      ['UNPLACED', '5'],
    ]);
  });

  it('lists a new author on the title page', () => {
    const items = reviewOf(
      sent,
      editFile(sent.file, [['Moss, A.', 'Moss, A.; Fern, B.']]),
    );
    expect(items).toMatchObject([
      { kind: 'UNPLACED', detail: expect.stringContaining('title page') },
    ]);
  });
});

describe('comments', () => {
  const commentRange = (id: number, content: string) =>
    `</w:t></w:r><w:commentRangeStart w:id="${id}"/><w:r><w:t xml:space="preserve">${content}</w:t></w:r><w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r><w:r><w:t xml:space="preserve">`;
  it('ties each comment to the words it is about', () => {
    const file = withComments(
      editFile(sent.file, [
        ['Cities', commentRange(4, 'Cities')],
        ['stayed cold', commentRange(5, 'stayed cold')],
      ]),
      [
        { id: 4, text: 'Which ones?' },
        { id: 5, text: 'How cold?' },
      ],
    );
    const items = reviewOf(sent, file);
    expect(items).toMatchObject([
      {
        kind: 'COMMENT',
        author: 'Robin Vale',
        added: 'Cities',
        comment: { text: 'Which ones?', quote: 'Cities', initials: 'RV' },
      },
      { kind: 'COMMENT', comment: { text: 'How cold?' } },
    ]);
    const passages = items.map(({ comment: own }) =>
      sent.sentCopy.sources[own?.anchor?.key ?? ''].slice(
        own?.anchor?.start,
        own?.anchor?.end,
      ),
    );
    expect(passages).toEqual(['Cities', 'stayed cold']);
  });

  it('keeps the place of a comment on words that were changed', () => {
    const file = withComments(
      editFile(sent.file, [
        [
          'Cities',
          `</w:t></w:r><w:commentRangeStart w:id="4"/>${deleted('Cities')}${inserted(run('Towns'))}<w:commentRangeEnd w:id="4"/><w:r><w:t xml:space="preserve">`,
        ],
      ]),
      [{ id: 4, text: 'Better word' }],
    );
    const own = reviewOf(sent, file).find(
      ({ kind }) => kind === 'COMMENT',
    )?.comment;
    expect(INTRODUCTION.slice(own?.anchor?.start, own?.anchor?.end)).toBe(
      'Cities',
    );
  });
});

it('reports a file that is of another paper as mostly without a place', () => {
  const other = readWordReview(
    editFile(withoutMarks(sent.file), [
      [
        paragraphXml(withoutMarks(sent.file), 'Snow holds '),
        `<w:p>${run('Rivers run to the sea and never look back at all.')}</w:p>`,
      ],
      [SAMPLES, run('Boats float.')],
    ]),
  );
  const items = buildReviewItems(other, sent.sentCopy);
  expect(items.map(({ kind }) => kind).sort()).toEqual([
    'PARAGRAPH_ADDED',
    'PARAGRAPH_ADDED',
    'PARAGRAPH_DELETED',
    'PARAGRAPH_DELETED',
  ]);
  expect(applied(sent, items, METHODS_KEY)).toBe(
    METHODS.replace(
      'Samples stayed cold. They were filtered twice.',
      'Boats float.',
    ),
  );
});
