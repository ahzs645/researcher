import {
  buildCommentThreads,
  plainPieces,
  readableQuote,
} from '@/local-db/research/components/composer/comments/paperCommentThreads';
import { selectPassage } from '@/local-db/research/components/composer/comments/showPassage';
import {
  anchorAt,
  findPassage,
} from '@/local-db/research/word-review/comments/commentAnchors';
import { type CommentRecord } from '@/local-db/research/word-review/comments/commentFields';

const CONTENT = 'Snow falls. It melts in **late** spring [@lee2019]. It melts.';

const comment = (
  id: string,
  quote: string,
  fields: Partial<CommentRecord> = {},
): CommentRecord =>
  ({
    id,
    manuscriptId: 'm',
    body: id,
    quote,
    anchorObject: 'manuscriptSection',
    anchorRecordId: 'one',
    anchorField: 'content',
    anchorStart: CONTENT.indexOf(quote),
    writtenAt: '2026-03-02T11:00:00Z',
    ...fields,
  }) as CommentRecord;

describe('the comments beside a paper', () => {
  const sections = [{ id: 'one', name: 'Introduction', content: CONTENT }];

  it('follows the text, with replies under what they answer', () => {
    const threads = buildCommentThreads(
      [
        comment('later', 'spring'),
        comment('reply', '', { parentCommentId: 'first', anchorObject: null }),
        comment('first', 'Snow falls'),
      ],
      sections,
      [],
    );
    expect(
      threads.map((thread) => [
        thread.comment.id,
        thread.replies.map(({ id }) => id),
        thread.placeLabel,
        thread.isLost,
      ]),
    ).toEqual([
      ['first', ['reply'], 'Introduction', false],
      ['later', [], 'Introduction', false],
    ]);
  });

  it('keeps a comment whose words or section are gone, and says so', () => {
    const threads = buildCommentThreads(
      [
        comment('words', 'Glaciers calve into the sea', { anchorStart: 3 }),
        comment('section', 'Snow', { anchorRecordId: 'deleted' }),
      ],
      sections,
      [],
    );
    expect(threads.map(({ isLost }) => isLost)).toEqual([true, true]);
  });
});

it('quotes a passage without its signs', () => {
  expect(readableQuote('in **late** spring', new Map())).toBe('in late spring');
  expect(plainPieces('in **late** spring [@lee2019].')).toEqual([
    { text: 'in', start: 0 },
    { text: 'late', start: 5 },
    { text: 'spring', start: 12 },
    { text: '.', start: 29 },
  ]);
});

it('selects the right one of two equal passages on the page', () => {
  const page = document.createElement('div');
  page.innerHTML =
    '<p>Snow falls. It melts in <b>late</b> spring <i>(Lee, 2019)</i>. It melts.</p>';
  document.body.append(page);
  HTMLElement.prototype.scrollIntoView = jest.fn();
  const start = CONTENT.lastIndexOf('It melts');
  expect(selectPassage(page, CONTENT, { start, end: start + 8 })).toBe(true);
  const range = window.getSelection()?.getRangeAt(0);
  expect(range?.toString()).toBe('It melts');
  expect(range?.startContainer.textContent).toBe('. It melts.');
});

it('finds and quotes words around a number and an optional passage', () => {
  const source =
    'The slope was {{slope}} here. [[option:aside/a]]Not said.[[with]]Said twice.[[/option]] The end.';
  const page = document.createElement('div');
  // As the editor shows it: the number as it prints, both sides of a passage.
  page.innerHTML =
    '<p>The slope was <button>7.25</button> here. <span>Not said.</span><span>Said twice.</span> The end.</p>';
  document.body.append(page);
  const quote = '{{slope}} here. [[option:aside/a]]Not said.';
  const start = source.indexOf(quote);
  const anchor = anchorAt(
    { objectName: 'manuscriptSection', recordId: 's', field: 'content' },
    source,
    { start, end: start + quote.length },
  );
  const passage = findPassage(source, anchor);
  expect(passage).toEqual({ start, end: start + quote.length });
  if (passage === undefined) throw new Error('no passage');
  expect(selectPassage(page, source, passage)).toBe(true);
  expect(window.getSelection()?.toString()).toBe('Not said.');
  expect(
    readableQuote(
      quote,
      new Map([['slope', { status: 'READY', text: '7.25', result: 7.25 }]]),
    ),
  ).toBe('7.25 here. Not said.');
  page.remove();
});
