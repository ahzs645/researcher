import 'fake-indexeddb/auto';

import Dexie from 'dexie';

import { getBridgeDatabaseNames } from '@/local-db/data-source/bridgeDatabaseNames';
import {
  closeBridgeDataSourceForReset,
  getBridgeDataSource,
} from '@/local-db/data-source/buildBridgeDataSource';
import { renameFigureKey } from '@/local-db/research/renameFigureKey';

const readField = async (objectName: string, id: string, field: string) =>
  (await getBridgeDataSource().db.table(objectName).get(id))?.[field];

describe('renameFigureKey', () => {
  beforeEach(async () => {
    closeBridgeDataSourceForReset();
    await Dexie.delete(getBridgeDatabaseNames('blank').records);
    const dataSource = getBridgeDataSource();
    const paper = { manuscriptId: 'paper' };
    await dataSource.createOne(
      'manuscript',
      {
        id: 'paper',
        name: 'Paper',
        coverLetter: 'See [#fig-a].',
        submissionExtras: '{"amt":{"SHORT_SUMMARY":"In [#fig-a]."}}',
      },
      {},
    );
    await dataSource.createOne(
      'reviewerComment',
      {
        ...paper,
        id: 'review',
        commentText: 'What is [#fig-a]?',
        replyText: 'See [#fig-a].',
      },
      {},
    );
    await dataSource.createOne(
      'manuscriptSection',
      { ...paper, id: 'text', content: '[#fig-a] [[asset:fig-a]] [#fig-b]' },
      {},
    );
    await dataSource.createOne(
      'manuscriptSection',
      { id: 'other-paper', manuscriptId: 'other', content: '[#fig-a]' },
      {},
    );
    await dataSource.createOne(
      'figure',
      { ...paper, id: 'a', refKey: 'fig-a', caption: 'Compare [#fig-a].' },
      {},
    );
    await dataSource.createOne(
      'figure',
      {
        ...paper,
        id: 'b',
        refKey: 'fig-b',
        caption: 'As in [#fig-a].',
        tableData: '| [#fig-a] |',
      },
      {},
    );
  });

  it('rewrites the text, the captions, the tables and the letter', async () => {
    const { db } = getBridgeDataSource();
    await renameFigureKey({ database: db, figureId: 'a', nextKey: 'fig-z' });

    expect(await readField('figure', 'a', 'refKey')).toBe('fig-z');
    expect(await readField('manuscript', 'paper', 'submissionExtras')).toBe(
      '{"amt":{"SHORT_SUMMARY":"In [#fig-z]."}}',
    );
    expect(await readField('reviewerComment', 'review', 'replyText')).toBe(
      'See [#fig-z].',
    );
    expect(await readField('reviewerComment', 'review', 'commentText')).toBe(
      'What is [#fig-a]?',
    );
    expect(await readField('figure', 'a', 'caption')).toBe('Compare [#fig-z].');
    expect(await readField('figure', 'b', 'caption')).toBe('As in [#fig-z].');
    expect(await readField('figure', 'b', 'tableData')).toBe('| [#fig-z] |');
    expect(await readField('manuscriptSection', 'text', 'content')).toBe(
      '[#fig-z] [[asset:fig-z]] [#fig-b]',
    );
    expect(await readField('manuscript', 'paper', 'coverLetter')).toBe(
      'See [#fig-z].',
    );
    expect(await readField('manuscriptSection', 'other-paper', 'content')).toBe(
      '[#fig-a]',
    );
  });

  it('changes nothing when the key is taken', async () => {
    const { db } = getBridgeDataSource();
    await expect(
      renameFigureKey({ database: db, figureId: 'a', nextKey: 'FIG-B' }),
    ).rejects.toThrow('already the key');
    expect(await readField('figure', 'a', 'refKey')).toBe('fig-a');
    expect(await readField('figure', 'b', 'caption')).toBe('As in [#fig-a].');
  });
});
