import {
  acceptDecision,
  buildReviewEntries,
  countEntries,
  decideAll,
  filterEntries,
  groupEntries,
  isClear,
  isOpen,
  listAuthors,
} from '@/local-db/research/components/composer/word-review/wordReviewEntries';
import { type CommentRecord } from '@/local-db/research/word-review/comments/commentFields';
import {
  type ReceivedFile,
  type ReviewDecisions,
  type ReviewItem,
} from '@/local-db/research/word-review/wordReviewTypes';

const KEY = 'manuscriptSection/one/content';
const SENT = 'Snow falls on cities. It melts in spring [@lee2019].';

const item = (id: string, fields: Partial<ReviewItem> = {}): ReviewItem => ({
  id,
  kind: 'REPLACED',
  author: 'Robin Vale',
  isTracked: true,
  key: KEY,
  order: 0,
  before: '',
  removed: 'old',
  added: 'new',
  after: '',
  removedTokens: [],
  splices: [],
  ...fields,
});

const change = (
  id: string,
  from: string,
  to: string,
  fields: Partial<ReviewItem> = {},
): ReviewItem => {
  const start = SENT.indexOf(from);
  return item(id, {
    splices: [{ key: KEY, start, end: start + from.length, text: to }],
    ...fields,
  });
};

const comment = (
  id: string,
  text: string,
  fields: Partial<ReviewItem> = {},
  parentFileId?: string,
): ReviewItem =>
  item(id, {
    kind: 'COMMENT',
    date: '2026-03-02T11:00:00Z',
    comment: {
      fileId: id,
      ...(parentFileId === undefined ? {} : { parentFileId }),
      text,
      isResolved: false,
      quote: 'cities',
    },
    ...fields,
  });

const build = (
  items: ReviewItem[],
  decisions: ReviewDecisions = {},
  now = SENT,
  comments: CommentRecord[] = [],
) => {
  const file: ReceivedFile = {
    version: 1,
    fileName: 'back.docx',
    receivedAt: '2026-03-03T00:00:00Z',
    basis: 'SENT_COPY',
    items,
    sources: { [KEY]: SENT },
  };
  return buildReviewEntries({ file, decisions }, { [KEY]: now }, comments);
};

describe('the cards of a review', () => {
  it('decides a comment together with its replies', () => {
    const [entry, ...others] = build([
      comment('1', 'Which ones?'),
      comment('2', 'All of them.', { author: 'Kit Marsh' }, '1'),
    ]);
    expect(others).toEqual([]);
    expect(entry.replies.map(({ id }) => id)).toEqual(['2']);
    expect(decideAll([entry], { state: 'ACCEPTED' })).toEqual({
      '1': { state: 'ACCEPTED' },
      '2': { state: 'ACCEPTED' },
    });
    expect(listAuthors([entry])).toEqual(['Robin Vale', 'Kit Marsh']);
    expect(
      filterEntries([entry], { shown: 'ALL', author: 'Kit Marsh' }),
    ).toHaveLength(1);
  });

  it('keeps a reply whose comment is not in the file', () => {
    expect(build([comment('2', 'All of them.', {}, 'gone')])).toHaveLength(1);
  });

  it('does not ask again about a comment that is in the paper', () => {
    const known = {
      id: 'c',
      manuscriptId: 'm',
      body: 'Which ones?',
      authorName: 'Robin Vale',
      writtenAt: '2026-03-02T11:00:00Z',
    } as CommentRecord;
    const [same, news] = [
      build([comment('1', 'Which ones?')], {}, SENT, [known])[0],
      build(
        [
          comment('1', 'Which ones?'),
          comment('2', 'All.', { author: 'Kit Marsh' }, '1'),
        ],
        {},
        SENT,
        [known],
      )[0],
    ];
    expect(isOpen(same)).toBe(false);
    expect(isOpen(news)).toBe(true);
  });
});

it('takes a thread that is settled in the paper too as known', () => {
  const settled = (
    id: string,
    text: string,
    author: string,
    parentFileId?: string,
  ) => {
    const own = comment(id, text, { author }, parentFileId);
    return {
      ...own,
      comment: own.comment && { ...own.comment, isResolved: true },
    };
  };
  const record = (body: string, authorName: string, isResolved?: boolean) =>
    ({
      id: body,
      manuscriptId: 'm',
      body,
      authorName,
      writtenAt: '2026-03-02T11:00:00Z',
      ...(isResolved === undefined ? {} : { isResolved }),
    }) as CommentRecord;
  const thread = [
    settled('1', 'Which ones?', 'Robin Vale'),
    settled('2', 'All.', 'Kit Marsh', '1'),
  ];
  const isKnown = (isResolved: boolean) =>
    build(thread, {}, SENT, [
      record('Which ones?', 'Robin Vale', isResolved),
      record('All.', 'Kit Marsh'),
    ])[0].isKnown;
  expect(isKnown(true)).toBe(true);
  // Settled in Word only.
  expect(isKnown(false)).toBe(false);
});

describe('what goes along with "accept all"', () => {
  it('leaves out captions, changes of both sides and edits in a citation', () => {
    const entries = build(
      [
        change('plain', 'cities', 'towns'),
        change('caption', 'melts', 'thaws', { caution: { kind: 'CAPTION' } }),
        change('both', 'Snow', 'Sleet'),
        change('citation', '[@lee2019]', '[@lee2019]', {
          caution: { kind: 'CITATION', token: '[@lee2019]' },
        }),
      ],
      {},
      SENT.replace('Snow', 'Hail'),
    );
    expect(entries.filter(isClear).map(({ id }) => id)).toEqual(['plain']);
    expect(
      filterEntries(entries, { shown: 'CAREFUL', author: null }).map(
        ({ id }) => id,
      ),
    ).toEqual(['caption', 'both', 'citation']);
    const [, , both, citation] = entries;
    expect(acceptDecision(both)).toEqual({
      state: 'ACCEPTED',
      text: 'Sleet',
      mine: 'Hail',
    });
    expect(acceptDecision(citation)).toBeUndefined();
  });

  it('asks again when the paper changed after a change was accepted', () => {
    const [entry] = build(
      [change('a', 'Snow', 'Sleet')],
      { a: { state: 'ACCEPTED' } },
      SENT.replace('Snow', 'Hail'),
    );
    expect(entry).toMatchObject({ isOutOfDate: true, decision: undefined });
    expect(countEntries([entry])).toMatchObject({ accepted: 0, open: 1 });
  });
});

it('does not count a remark about the file as an untracked change', () => {
  const entries = build([
    item('remark', {
      kind: 'UNPLACED',
      isTracked: false,
      removed: '',
      added: '',
      key: undefined,
    }),
    change('typed', 'cities', 'towns', { isTracked: false, order: 1 }),
  ]);
  expect(
    filterEntries(entries, { shown: 'UNTRACKED', author: null }).map(
      ({ id }) => id,
    ),
  ).toEqual(['typed']);
});

it('groups by section, with figures under theirs', () => {
  const entries = build([
    item('elsewhere', { key: undefined }),
    item('loose', { key: 'figure/loose/caption' }),
    item('figure', { key: 'figure/map/caption' }),
    item('title', { key: 'manuscript/m/name' }),
    item('text'),
  ]);
  const groups = groupEntries(
    entries,
    [{ id: 'one', name: 'Introduction' }],
    [
      { id: 'map', sectionId: 'one' },
      { id: 'loose', sectionId: null },
    ],
  );
  expect(
    groups.map(({ title, entries: own }) => [title, own.map(({ id }) => id)]),
  ).toEqual([
    ['Title and front matter', ['title']],
    ['Introduction', ['figure', 'text']],
    ['Figures and tables', ['loose']],
    ['Elsewhere in the file', ['elsewhere']],
  ]);
});
