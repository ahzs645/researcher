import 'fake-indexeddb/auto';

import Dexie from 'dexie';

import { getBridgeDatabaseNames } from '@/local-db/data-source/bridgeDatabaseNames';
import {
  closeBridgeDataSourceForReset,
  getBridgeDataSource,
} from '@/local-db/data-source/buildBridgeDataSource';
import {
  PaperChangedError,
  replaceCombinedFigures,
  restoreCombinedFigures,
} from '@/local-db/research/replaceCombinedFigures';

const readRecord = (objectName: string, id: string) =>
  getBridgeDataSource().db.table(objectName).get(id);

const part = (id: string, diagramSource = `{"${id}"}`) => ({
  figure: { id, refKey: `fig-${id}`, diagramSource },
  panelCount: 1,
});

const replace = (parts = [part('a'), part('b')]) =>
  replaceCombinedFigures({
    database: getBridgeDataSource().db,
    manuscriptId: 'paper',
    combinedKey: 'both',
    combinedId: 'combined',
    parts,
  });

describe('replaceCombinedFigures', () => {
  beforeEach(async () => {
    closeBridgeDataSourceForReset();
    await Dexie.delete(getBridgeDatabaseNames('blank').records);
    const dataSource = getBridgeDataSource();
    const paper = { manuscriptId: 'paper' };
    const create = (objectName: string, record: Record<string, unknown>) =>
      dataSource.createOne(objectName, record, {});
    await create('manuscript', {
      id: 'paper',
      name: 'Paper',
      coverLetter: 'See [#fig-b].',
    });
    await create('manuscriptSection', {
      ...paper,
      id: 'second',
      orderIndex: 2,
      content: 'Then [#fig-b].\n\n[[asset:fig-b]]',
    });
    await create('manuscriptSection', {
      ...paper,
      id: 'first',
      orderIndex: 1,
      content: 'See [#fig-a].\n\n[[asset:fig-a]]',
    });
    for (const id of ['a', 'b']) {
      await create('figure', {
        ...paper,
        id,
        refKey: `fig-${id}`,
        diagramSource: `{"${id}"}`,
      });
    }
    await create('figure', {
      ...paper,
      id: 'combined',
      refKey: 'both',
      caption: '(a) One. (b) Unlike [#fig-a].',
    });
  });

  it('should point the whole paper at the panels and delete the parts', async () => {
    await replace();
    expect((await readRecord('manuscriptSection', 'first')).content).toBe(
      'See [#both]a.\n\n[[asset:both]]',
    );
    expect((await readRecord('manuscriptSection', 'second')).content).toBe(
      'Then [#both]b.\n\n',
    );
    expect((await readRecord('manuscript', 'paper')).coverLetter).toBe(
      'See [#both]b.',
    );
    expect((await readRecord('figure', 'combined')).caption).toBe(
      '(a) One. (b) Unlike [#both]a.',
    );
    expect((await readRecord('figure', 'a')).deletedAt).toEqual(
      expect.any(String),
    );
  });

  it('should change nothing when a chart was edited in the meantime', async () => {
    await expect(replace([part('a'), part('b', '{"older"}')])).rejects.toThrow(
      PaperChangedError,
    );
    expect((await readRecord('manuscriptSection', 'first')).content).toContain(
      '[#fig-a]',
    );
    expect((await readRecord('figure', 'a')).deletedAt ?? null).toBeNull();
  });

  it('should take the figure apart again, but not over later edits', async () => {
    const changed = await replace();
    const { db } = getBridgeDataSource();
    const undo = { database: db, combinedId: 'combined', changed };
    const edited = await readRecord('manuscriptSection', 'first');
    await db
      .table('manuscriptSection')
      .put({ ...edited, content: 'New text', updatedAt: 'later' });
    await expect(restoreCombinedFigures(undo)).rejects.toThrow(
      PaperChangedError,
    );
    expect((await readRecord('figure', 'a')).deletedAt).not.toBeNull();

    await db.table('manuscriptSection').put(edited);
    await restoreCombinedFigures(undo);
    expect((await readRecord('manuscriptSection', 'first')).content).toBe(
      'See [#fig-a].\n\n[[asset:fig-a]]',
    );
    expect((await readRecord('figure', 'a')).deletedAt ?? null).toBeNull();
    expect((await readRecord('figure', 'combined')).deletedAt).toEqual(
      expect.any(String),
    );
  });
});
