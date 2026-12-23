import {
  anchorAt,
  findPassage,
  followAnchor,
} from '@/local-db/research/word-review/comments/commentAnchors';

const FIELD = {
  objectName: 'manuscriptSection' as const,
  recordId: 'one',
  field: 'content',
};
const TEXT =
  'Snow falls on cities [@lee2019]. It melts in spring. Snow falls on fields.';

const anchorOn = (words: string, text = TEXT, from = 0) => {
  const start = text.indexOf(words, from);
  return anchorAt(FIELD, text, { start, end: start + words.length });
};

const passageIn = (text: string, anchor: ReturnType<typeof anchorOn>) => {
  const passage = findPassage(text, anchor);
  return passage === undefined
    ? undefined
    : text.slice(passage.start, passage.end);
};

describe('comments and the words they are about', () => {
  it('finds the words again after text was put before them', () => {
    const text = `A new opening sentence. ${TEXT}`;
    expect(findPassage(text, anchorOn('melts'))?.start).toBe(
      text.indexOf('melts'),
    );
  });

  it('tells two equal passages apart by what stands around them', () => {
    const second = anchorOn('Snow falls on', TEXT, 10);
    const text = TEXT.replace('It melts in spring. ', '');
    expect(findPassage(text, second)?.start).toBe(
      text.lastIndexOf('Snow falls on'),
    );
  });

  it('does not take a short word somewhere else for the passage', () => {
    expect(
      findPassage('Quite another text that melts too.', anchorOn('melts')),
    ).toBeUndefined();
  });

  it('follows an edit inside the passage', () => {
    const after = TEXT.replace('melts in spring', 'melts slowly in spring');
    const moved = followAnchor(anchorOn('It melts in spring'), TEXT, after);
    expect(moved?.quote).toBe('It melts slowly in spring');
  });

  it('keeps what it was about when the words are deleted', () => {
    const anchor = anchorOn('It melts in spring. ');
    const after = TEXT.replace('It melts in spring. ', '');
    expect(followAnchor(anchor, TEXT, after)).toBeUndefined();
    expect(anchor.quote).toBe('It melts in spring. ');
  });

  it('finds a passage rewritten elsewhere between its neighbours', () => {
    const after = TEXT.replace('It melts in spring', 'It goes in April');
    expect(passageIn(after, anchorOn('It melts in spring. '))).toBe(
      'It goes in April. ',
    );
  });

  it('keeps a comment on a place without words', () => {
    const at = TEXT.indexOf('It melts');
    const anchor = anchorAt(FIELD, TEXT, { start: at, end: at });
    const after = `More. ${TEXT}`;
    expect(findPassage(after, anchor)?.start).toBe(after.indexOf('It melts'));
  });
});
