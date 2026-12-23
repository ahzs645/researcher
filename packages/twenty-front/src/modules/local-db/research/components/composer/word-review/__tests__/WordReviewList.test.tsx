import { fireEvent, render, screen } from '@testing-library/react';

import {
  buildReviewEntries,
  type ReviewGroup,
} from '@/local-db/research/components/composer/word-review/wordReviewEntries';
import { WordReviewList } from '@/local-db/research/components/composer/word-review/WordReviewList';
import { type ReviewItem } from '@/local-db/research/word-review/wordReviewTypes';

const KEY = 'manuscriptSection/one/content';
const SENT = 'Snow falls on cities.';

const change = (id: string, from: string, to: string): ReviewItem => ({
  id,
  kind: 'REPLACED',
  author: 'Robin Vale',
  isTracked: true,
  key: KEY,
  order: SENT.indexOf(from),
  before: SENT.slice(0, SENT.indexOf(from)),
  removed: from,
  added: to,
  after: SENT.slice(SENT.indexOf(from) + from.length),
  removedTokens: [],
  splices: [
    {
      key: KEY,
      start: SENT.indexOf(from),
      end: SENT.indexOf(from) + from.length,
      text: to,
    },
  ],
});

const renderList = (now = SENT) => {
  const entries = buildReviewEntries(
    {
      file: {
        version: 1,
        fileName: 'back.docx',
        receivedAt: '2026-03-03T00:00:00Z',
        basis: 'SENT_COPY',
        items: [
          change('first', 'Snow', 'Sleet'),
          change('second', 'cities', 'towns'),
        ],
        sources: { [KEY]: SENT },
      },
      decisions: {},
    },
    { [KEY]: now },
    [],
  );
  const groups: ReviewGroup[] = [{ id: 'one', title: 'Introduction', entries }];
  const onDecide = jest.fn();
  render(
    <WordReviewList
      groups={groups}
      isBusy={false}
      onDecide={onDecide}
      onDecideMany={jest.fn()}
    />,
  );
  return onDecide;
};

const cards = () => screen.getAllByRole('article');

describe('deciding by key', () => {
  it('accepts with A and rejects with R', () => {
    const onDecide = renderList();
    fireEvent.keyDown(cards()[0], { key: 'a' });
    expect(onDecide).toHaveBeenCalledWith({ first: { state: 'ACCEPTED' } });
    fireEvent.keyDown(cards()[1], { key: 'r' });
    expect(onDecide).toHaveBeenCalledWith({ second: { state: 'REJECTED' } });
  });

  it('leaves the browser its own shortcuts', () => {
    const onDecide = renderList();
    fireEvent.keyDown(cards()[0], { key: 'a', ctrlKey: true });
    fireEvent.keyDown(cards()[0], { key: 'r', metaKey: true });
    expect(onDecide).not.toHaveBeenCalled();
  });

  it('does not decide by key what both sides changed', () => {
    const onDecide = renderList('Hail falls on cities.');
    fireEvent.keyDown(cards()[0], { key: 'a' });
    expect(onDecide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Take theirs' }));
    expect(onDecide).toHaveBeenCalledWith({
      first: { state: 'ACCEPTED', text: 'Sleet', mine: 'Hail' },
    });
  });

  it('takes the wording the author wrote, and no keys while writing', () => {
    const onDecide = renderList();
    fireEvent.keyDown(cards()[1], { key: 'e' });
    const editor = screen.getByRole('textbox');
    fireEvent.keyDown(editor, { key: 'a' });
    expect(onDecide).not.toHaveBeenCalled();
    fireEvent.change(editor, { target: { value: 'villages' } });
    fireEvent.click(
      screen.getByRole('button', { name: /^Accept this wording/ }),
    );
    expect(onDecide).toHaveBeenCalledWith({
      second: { state: 'ACCEPTED', text: 'villages' },
    });
  });
});
