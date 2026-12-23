import {
  placeReviewItems,
  planReview,
} from '@/local-db/research/word-review/reviewMerge';
import {
  type ReviewDecisions,
  type ReviewItem,
  type SourceSplice,
} from '@/local-db/research/word-review/wordReviewTypes';

const KEY = 'manuscriptSection/one/content';
const SENT = 'Snow falls on cities. It melts in spring. Rivers carry it away.';

const change = (
  id: string,
  from: string,
  to: string,
  at = SENT.indexOf(from),
): ReviewItem =>
  item(id, [{ key: KEY, start: at, end: at + from.length, text: to }]);

const item = (id: string, splices: SourceSplice[]): ReviewItem => ({
  id,
  kind: 'REPLACED',
  isTracked: true,
  order: 0,
  before: '',
  removed: '',
  added: '',
  after: '',
  removedTokens: [],
  splices,
});

const accept = (...ids: string[]): ReviewDecisions =>
  Object.fromEntries(ids.map((id) => [id, { state: 'ACCEPTED' as const }]));

const plan = (
  items: ReviewItem[],
  decisions: ReviewDecisions,
  now: string | undefined,
) => planReview({ items, sources: { [KEY]: SENT } }, decisions, { [KEY]: now });

describe('bringing changes into a paper', () => {
  it('changes nothing when nothing is accepted', () => {
    const items = [change('a', 'cities', 'towns')];
    expect(plan(items, {}, SENT).texts).toEqual({});
    expect(plan(items, { a: { state: 'REJECTED' } }, SENT).texts).toEqual({});
  });

  it('puts in the accepted ones only', () => {
    const items = [
      change('a', 'cities', 'towns'),
      change('b', 'spring', 'April'),
      change('c', 'away', 'off'),
    ];
    expect(plan(items, accept('a', 'c'), SENT).texts[KEY]).toBe(
      'Snow falls on towns. It melts in spring. Rivers carry it off.',
    );
  });

  it('fits them around what the author wrote meanwhile', () => {
    const now = `First of all: ${SENT.replace('It melts', 'All of it melts')}`;
    const items = [
      change('a', 'cities', 'towns'),
      change('b', 'spring', 'April'),
    ];
    expect(plan(items, accept('a', 'b'), now)).toMatchObject({
      texts: {
        [KEY]:
          'First of all: Snow falls on towns. All of it melts in April. Rivers carry it away.',
      },
      waiting: [],
    });
  });

  it('shows both versions when both changed the same words', () => {
    const now = SENT.replace('cities', 'villages');
    const items = [change('a', 'cities', 'towns')];
    const place = placeReviewItems(
      { items, sources: { [KEY]: SENT } },
      {},
      { [KEY]: now },
    ).get('a');
    expect(place).toMatchObject({
      standing: 'CONFLICT',
      conflict: { original: 'cities', mine: 'villages', theirs: 'towns' },
    });
    expect(plan(items, accept('a'), now)).toMatchObject({
      texts: {},
      waiting: ['a'],
    });
    expect(
      plan(
        items,
        { a: { state: 'ACCEPTED', text: 'small towns', mine: 'villages' } },
        now,
      ).texts[KEY],
    ).toContain('on small towns.');
    // The author went on writing after choosing.
    expect(
      plan(
        items,
        { a: { state: 'ACCEPTED', text: 'small towns', mine: 'villages' } },
        SENT.replace('cities', 'hamlets'),
      ).waiting,
    ).toEqual(['a']);
  });

  it('knows a change the author made too', () => {
    const now = SENT.replace('cities', 'towns');
    expect(plan([change('a', 'cities', 'towns')], accept('a'), now)).toEqual({
      texts: {},
      splices: [],
      applied: ['a'],
      waiting: [],
    });
  });

  it('says when the section is gone', () => {
    const items = [change('a', 'cities', 'towns')];
    expect(
      placeReviewItems(
        { items, sources: { [KEY]: SENT } },
        {},
        { [KEY]: undefined },
      ).get('a')?.standing,
    ).toBe('GONE');
    expect(plan(items, accept('a'), undefined).waiting).toEqual(['a']);
  });

  it('keeps two additions at one place in their order, also one by one', () => {
    const end = SENT.length;
    const items = ['One.', 'Two.', 'Three.'].map((text, index) =>
      item(`${index}`, [{ key: KEY, start: end, end, text: `\n\n${text}` }]),
    );
    const all = `${SENT}\n\nOne.\n\nTwo.\n\nThree.`;
    expect(plan(items, accept('0', '1', '2'), SENT).texts[KEY]).toBe(all);
    const first = plan(items, accept('0', '2'), SENT).texts[KEY];
    expect(
      plan(
        items,
        {
          0: { state: 'APPLIED' },
          1: { state: 'ACCEPTED' },
          2: { state: 'APPLIED' },
        },
        first,
      ).texts[KEY],
    ).toBe(all);
  });

  it('takes over the author’s own wording', () => {
    expect(
      plan(
        [change('a', 'cities', 'towns')],
        { a: { state: 'ACCEPTED', text: 'large towns' } },
        SENT,
      ).texts[KEY],
    ).toContain('on large towns.');
  });

  it('goes on after a first round of changes', () => {
    const items = [
      change('a', 'cities', 'very small towns'),
      change('b', 'spring', 'April'),
    ];
    const now = plan(items, accept('a'), SENT).texts[KEY];
    expect(
      plan(items, { a: { state: 'APPLIED' }, b: { state: 'ACCEPTED' } }, now)
        .texts[KEY],
    ).toBe(
      'Snow falls on very small towns. It melts in April. Rivers carry it away.',
    );
  });

  it('leaves the second of two changes to the same words for later', () => {
    const items = [
      change('a', 'falls on cities', 'covers towns'),
      change('b', 'cities', 'villages'),
    ];
    expect(plan(items, accept('a', 'b'), SENT)).toMatchObject({
      applied: ['a'],
      waiting: ['b'],
    });
  });
});
