import {
  joinWithPrevious,
  renameReviewer,
  splitDraftAt,
  splitReviews,
} from '@/local-db/research/revisions/reviewSplit';
import { buildReplyDocument } from '@/local-db/research/revisions/replyDocument';
import {
  findReplyProblems,
  type ReviewerComment,
  serializePassages,
  statusAfterReply,
} from '@/local-db/research/revisions/reviewerComments';

jest.mock('@react-pdf/renderer', () => ({ Text: 'TEXT', View: 'VIEW' }));

const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '');

describe('splitReviews', () => {
  it('finds reviewers and numbered comments', () => {
    const drafts = splitReviews(
      `Anonymous Referee #1

This is a careful study.

Major comments
1. The fit is not explained.

It should be.
2. Which filters?

RC2: 'Comment on amt-2026-1', Anonymous Referee #2
L12: Typo.
Line 40: Units are missing.`,
    );
    expect(drafts).toEqual([
      { reviewer: 'Anonymous Referee #1', text: 'This is a careful study.' },
      {
        reviewer: 'Anonymous Referee #1',
        text: 'Major comments\n1. The fit is not explained.\n\nIt should be.',
      },
      { reviewer: 'Anonymous Referee #1', text: '2. Which filters?' },
      {
        reviewer: 'RC2',
        text: "'Comment on amt-2026-1', Anonymous Referee #2",
      },
      { reviewer: 'RC2', text: 'L12: Typo.' },
      { reviewer: 'RC2', text: 'Line 40: Units are missing.' },
    ]);
  });

  it('cuts at blank lines when nothing is numbered', () => {
    expect(splitReviews('First thought.\n\nSecond\nthought.')).toEqual([
      { reviewer: 'Reviewer 1', text: 'First thought.' },
      { reviewer: 'Reviewer 1', text: 'Second\nthought.' },
    ]);
  });

  it('does not take a sentence for the name of a reviewer', () => {
    const text =
      'Reviewer 2 comments\nReviewer 1, who read it before, is right.\nReviewer 1 is wrong here.';
    const drafts = splitReviews(text);
    expect(new Set(drafts.map(({ reviewer }) => reviewer))).toEqual(
      new Set(['Reviewer 2']),
    );
  });

  it('drops no word of a review', () => {
    const text = `Opening words before any name.
Reviewer 1: Good paper.
General comments
- one
- two
Minor comments:
Reviewer B
p. 3, l. 4 unclear
Other remarks`;
    const all = splitReviews(text)
      .map(({ reviewer, text: comment }) => `${reviewer} ${comment}`)
      .join(' ');
    for (const word of text.match(/[\p{L}\p{N}]+/gu) ?? []) {
      expect(letters(all)).toContain(word);
    }
  });

  it('lets the author move the cuts', () => {
    const drafts = [
      { reviewer: 'A', text: 'one two' },
      { reviewer: 'A', text: 'three' },
      { reviewer: 'B', text: 'four' },
    ];
    expect(joinWithPrevious(drafts, 1)[0].text).toBe('one two\n\nthree');
    expect(splitDraftAt(drafts, 0, 4).map(({ text }) => text)).toEqual([
      'one',
      'two',
      'three',
      'four',
    ]);
    expect(splitDraftAt(drafts, 0, 0)).toEqual(drafts);
    expect(
      renameReviewer(drafts, 0, 'C').map(({ reviewer }) => reviewer),
    ).toEqual(['C', 'C', 'B']);
  });
});

describe('the reply', () => {
  const pages = [
    { page: 1, firstLine: 1, lines: ['The loss rises', 'with loading.'] },
    { page: 2, firstLine: 3, lines: ['It ends here.'] },
  ];
  const comment = (extra: Partial<ReviewerComment>): ReviewerComment => ({
    id: 'one',
    reviewer: 'Reviewer 1',
    commentNumber: 1,
    commentText: 'Why?',
    replyText: 'Because.',
    status: 'DONE',
    passages: serializePassages([{ id: 'p', text: 'rises with loading' }]),
    orderIndex: 0,
    ...extra,
  });

  it('takes the line numbers from the revised paper', () => {
    const reply = buildReplyDocument({
      title: 'Paper',
      comments: [comment({})],
      pages,
    });
    expect(reply.draftNotice).toBeNull();
    expect(reply.reviewers[0].entries[0].passages).toEqual([
      { place: 'Page 1, lines 1 to 2', text: '“rises with loading”' },
    ]);
  });

  it('stays a draft while a comment is open', () => {
    const comments = [
      comment({ id: 'a', replyText: '', status: 'OPEN' }),
      comment({ id: 'b', status: 'DRAFTED' }),
      comment({ id: 'c', replyText: 'See [TODO: number].' }),
      comment({
        id: 'd',
        passages: serializePassages([{ id: 'p', text: 'no longer there' }]),
      }),
      comment({ id: 'e' }),
    ];
    expect(
      buildReplyDocument({ title: 'Paper', comments, pages }).draftNotice,
    ).toBe('DRAFT. 4 comments are not finished.');
  });

  it('only warns about a reply that says nothing of a change', () => {
    expect(
      findReplyProblems([comment({ passages: '' })], pages).map(
        ({ isBlocking }) => isBlocking,
      ),
    ).toEqual([false]);
    expect(
      findReplyProblems([comment({ passages: '', hasNoChange: true })], pages),
    ).toEqual([]);
  });

  it('takes the place the author wrote for a table', () => {
    expect(
      findReplyProblems(
        [
          comment({
            passages: serializePassages([
              { id: 'p', text: 'cell', place: 'Table 2, page 5' },
            ]),
          }),
        ],
        pages,
      ),
    ).toEqual([]);
  });

  it('moves a comment on when a reply is written, never to done', () => {
    expect(statusAfterReply({ status: 'OPEN' }, 'x')).toBe('DRAFTED');
    expect(statusAfterReply({ status: 'DONE' }, 'x')).toBe('DONE');
    expect(statusAfterReply({ status: 'DONE' }, ' ')).toBe('OPEN');
  });
});
