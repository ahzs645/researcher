/** @jest-environment node */
import '@/local-db/research/history/__tests__/historyTestEnvironment';

import {
  anchorAt,
  NO_ANCHOR,
} from '@/local-db/research/word-review/comments/commentAnchors';
import {
  type CommentRecord,
  commentSourceKey,
} from '@/local-db/research/word-review/comments/commentFields';
import { wordComments } from '@/local-db/research/word-review/comments/exportComments';
import {
  INTRODUCTION,
  METHODS,
  reviewOf,
  sendPaper,
} from '@/local-db/research/word-review/__tests__/wordReviewFixture';

const comment = (
  id: string,
  body: string,
  fields: Partial<CommentRecord> = {},
): CommentRecord => ({
  id,
  createdAt: `2026-03-01T0${id}:00:00.000Z`,
  manuscriptId: 'paper',
  body,
  authorName: 'Robin Vale',
  authorInitials: 'RV',
  writtenAt: `2026-03-01T0${id}:00:00Z`,
  isResolved: false,
  ...NO_ANCHOR,
  ...fields,
});

const onWords = (words: string, text = INTRODUCTION, recordId = 'intro') => {
  const start = text.indexOf(words);
  return anchorAt(
    { objectName: 'manuscriptSection', recordId, field: 'content' },
    text,
    { start, end: start + words.length },
  );
};

const sendWith = async (comments: CommentRecord[]) => {
  const sent = await sendPaper(undefined, {
    editBeforeSave: (editor, sentCopy) =>
      editor.addComments(wordComments(comments, sentCopy)),
  });
  return reviewOf(sent, sent.file);
};

describe('the comments of a paper as comments in Word', () => {
  it('come back with their thread, their words and their authors', async () => {
    const comments = [
      comment('1', 'Which cities?', onWords('Cities add more')),
      comment('2', 'The large ones.', {
        parentCommentId: '1',
        authorName: 'Kit Marsh',
        authorInitials: 'KM',
      }),
      comment('3', 'Done?', {
        ...onWords('filtered twice', METHODS, 'methods'),
        isResolved: true,
      }),
    ];
    const items = await sendWith(comments);
    expect(items.map(({ kind }) => kind)).toEqual([
      'COMMENT',
      'COMMENT',
      'COMMENT',
    ]);
    const [question, answer, done] = items;
    expect(question).toMatchObject({
      author: 'Robin Vale',
      comment: { text: 'Which cities?', quote: 'Cities add more' },
    });
    expect(answer).toMatchObject({
      author: 'Kit Marsh',
      comment: {
        text: 'The large ones.',
        parentFileId: question.comment?.fileId,
      },
    });
    expect(done.comment?.isResolved).toBe(true);
    // Known again, so bringing the file back adds none of them twice.
    expect(
      items.map(({ author, date, comment: found }) =>
        commentSourceKey({ author, date, text: found?.text }),
      ),
    ).toEqual(
      comments.map(({ authorName, writtenAt, body }) =>
        commentSourceKey({ author: authorName, date: writtenAt, text: body }),
      ),
    );
  });

  it('cover a live part as a whole', async () => {
    const [found] = await sendWith([
      comment('1', 'Is this the right source?', onWords('[@lee2019]')),
    ]);
    expect(found.comment?.quote).toBe('(Lee, 2019)');
  });

  it('go to the title when their words are gone', async () => {
    const [found] = await sendWith([
      comment('1', 'About a lost sentence', {
        ...onWords('Cities add more'),
        quote: 'words that are nowhere',
        anchorBefore: 'nor is this in the text ',
        anchorAfter: ' nor any of this',
      }),
    ]);
    expect(found.comment?.quote).toBe('Metals in made-up snow');
  });
});
