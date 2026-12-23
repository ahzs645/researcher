import {
  buildPaper,
  openTestWorkspace,
  readAllRecords,
  type TestWorkspace,
  writePaper,
} from '@/local-db/research/workspace-archive/__tests__/workspaceTestEnvironment';

import { sourceFieldKey } from '@/local-db/research/word-review/wordReviewTypes';

import { findPassage } from '@/local-db/research/word-review/comments/commentAnchors';
import {
  addComment,
  addReviewComments,
  changeComment,
  copyComments,
  followTextChange,
  listComments,
  setCommentDeleted,
} from '@/local-db/research/word-review/comments/commentStore';

const FIELD = {
  objectName: 'manuscriptSection' as const,
  recordId: 'section-1',
  field: 'content',
};
const TEXT = 'Dust travels far.';
let workspace: TestWorkspace;
let count = 0;

beforeEach(async () => {
  count += 1;
  workspace = openTestWorkspace(`comments-${count}`);
  await writePaper(workspace.database, buildPaper());
});
afterEach(() => workspace.close());

const addOne = (body = 'How far?') =>
  addComment(workspace.database, {
    manuscriptId: 'manuscript-1',
    body,
    authorName: 'Robin Vale',
    place: { field: FIELD, text: TEXT, passage: { start: 5, end: 12 } },
  });

describe('the comments of a paper', () => {
  it('keeps who wrote it, and the words it is about', async () => {
    await addOne();
    const [comment] = await listComments(workspace.database, 'manuscript-1');
    expect(comment).toMatchObject({
      body: 'How far?',
      authorName: 'Robin Vale',
      authorInitials: 'RV',
      quote: 'travels',
      isResolved: false,
    });
  });

  it('does not touch the paper', async () => {
    const before = await readAllRecords(workspace.database);
    const { id } = await addOne();
    await changeComment(workspace.database, id, { isResolved: true });
    const after = await readAllRecords(workspace.database);
    expect({ ...after, manuscriptComment: [] }).toEqual(before);
  });

  it('deletes a comment with its replies, and brings them back', async () => {
    const root = await addOne();
    await addComment(workspace.database, {
      manuscriptId: 'manuscript-1',
      body: 'Very far.',
      authorName: 'Kit Marsh',
      parentCommentId: root.id,
    });
    await setCommentDeleted(workspace.database, root.id, true);
    expect(await listComments(workspace.database, 'manuscript-1')).toEqual([]);
    await setCommentDeleted(workspace.database, root.id, false);
    expect(await listComments(workspace.database, 'manuscript-1')).toHaveLength(
      2,
    );
  });

  it('moves with the text', async () => {
    await addOne();
    const after = 'As we know, dust travels very far.';
    expect(
      await followTextChange(workspace.database, {
        manuscriptId: 'manuscript-1',
        field: FIELD,
        before: TEXT,
        after,
      }),
    ).toHaveLength(1);
    const [comment] = await listComments(workspace.database, 'manuscript-1');
    expect(findPassage(after, comment)?.start).toBe(after.indexOf('travels'));
  });

  const fromWord = (fileId: string, text: string, parentFileId?: string) => ({
    id: `item-${fileId}`,
    kind: 'COMMENT' as const,
    author: 'Robin Vale',
    date: '2026-03-02T10:00:00Z',
    isTracked: true,
    order: 0,
    before: '',
    removed: '',
    added: '',
    after: '',
    splices: [],
    removedTokens: [],
    comment: {
      fileId,
      text,
      isResolved: false,
      quote: 'travels',
      ...(parentFileId === undefined
        ? { anchor: { key: sourceFieldKey(FIELD), start: 5, end: 12 } }
        : { parentFileId }),
    },
  });
  const receive = (items: ReturnType<typeof fromWord>[]) =>
    addReviewComments(workspace.database, {
      manuscriptId: 'manuscript-1',
      items,
      locate: ({ start, end }) => ({ text: TEXT, passage: { start, end } }),
      now: '2026-03-03T00:00:00.000Z',
    });

  it('opens a settled comment again when someone answers it', async () => {
    await receive([fromWord('1', 'How far?')]);
    const [root] = await listComments(workspace.database, 'manuscript-1');
    await changeComment(workspace.database, root.id, { isResolved: true });
    await receive([
      fromWord('7', 'How far?'),
      fromWord('8', 'Still not clear.', '7'),
    ]);
    const comments = await listComments(workspace.database, 'manuscript-1');
    expect(comments).toHaveLength(2);
    expect(comments.find(({ id }) => id === root.id)?.isResolved).toBe(false);
    expect(
      comments.find(({ parentCommentId }) => parentCommentId === root.id)?.body,
    ).toBe('Still not clear.');
  });

  it('gives a duplicate of the paper comments of its own', async () => {
    const root = await addOne();
    await addComment(workspace.database, {
      manuscriptId: 'manuscript-1',
      body: 'Very far.',
      authorName: 'Kit Marsh',
      parentCommentId: root.id,
    });
    const before = await listComments(workspace.database, 'manuscript-1');
    await copyComments(
      workspace.database,
      'manuscript-1',
      'copy',
      new Map([['section-1', 'section-copy']]),
    );
    const copies = await listComments(workspace.database, 'copy');
    const copiedRoot = copies.find(({ body }) => body === 'How far?');
    const reply = copies.find(({ body }) => body === 'Very far.');
    expect(copies).toHaveLength(2);
    expect(copiedRoot).toMatchObject({
      anchorRecordId: 'section-copy',
      quote: 'travels',
      authorName: 'Robin Vale',
    });
    expect(copiedRoot?.id).not.toBe(root.id);
    expect(reply?.parentCommentId).toBe(copiedRoot?.id);
    expect(await listComments(workspace.database, 'manuscript-1')).toEqual(
      before,
    );
  });
});
