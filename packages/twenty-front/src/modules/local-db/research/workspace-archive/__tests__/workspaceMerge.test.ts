import {
  buildPaper,
  editRecord,
  exportBytes,
  importBytes,
  openTestWorkspace,
  readAllRecords,
  type TestWorkspace,
  writePaper,
} from './workspaceTestEnvironment';

import { subscribeToWorkspaceChanges } from '@/local-db/data-source/workspaceChanges';
import { getResearchStarterRecords } from '@/local-db/research/researchSeedRecords';
import { readWorkspaceArchive } from '@/local-db/research/workspace-archive/workspaceArchiveRead';
import {
  applyWorkspaceImport,
  loadBothVersions,
  reviewWorkspaceImport,
} from '@/local-db/research/workspace-archive/workspaceImport';
import { groupPlannedChanges } from '@/local-db/research/workspace-backup/utils/describeImport';
import { byteSourceFromBytes } from '@/local-db/research/workspace-archive/workspaceZipReader';

const open: TestWorkspace[] = [];
let sequence = 0;
const openWorkspace = (): TestWorkspace => {
  sequence += 1;
  const workspace = openTestWorkspace(`merge-${sequence}`);
  open.push(workspace);
  return workspace;
};
afterEach(() => {
  open.splice(0).forEach((workspace) => workspace.close());
});

const review = async (workspace: TestWorkspace, bytes: Uint8Array) =>
  reviewWorkspaceImport(
    workspace,
    await readWorkspaceArchive(byteSourceFromBytes(bytes)),
  );

const decisionsOf = async (workspace: TestWorkspace, bytes: Uint8Array) =>
  Object.fromEntries(
    (await review(workspace, bytes)).plan.entries
      .filter(({ decision }) => decision !== 'SAME')
      .map(({ key, decision }) => [key, decision]),
  );

const get = (
  { database }: TestWorkspace,
  objectName: string,
  recordId: string,
) => database.table(objectName).get(recordId);

const PROJECT = {
  id: 'project-1',
  name: 'Dust',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
};

// Two browsers with the same paper, one restored from the other.
const openPair = async () => {
  const home = openWorkspace();
  const office = openWorkspace();
  await writePaper(home.database, { ...buildPaper(), project: [PROJECT] });
  await importBytes(office, await exportBytes(home));
  return { home, office };
};

describe('workspace import into a workspace with content', () => {
  it('has nothing to do when both are equal', async () => {
    const { home, office } = await openPair();
    expect(await decisionsOf(home, await exportBytes(office))).toEqual({});
  });

  it('takes what only the other side changed, and catches up its history', async () => {
    const { home, office } = await openPair();
    await editRecord(office, 'manuscriptSection', 'section-1', {
      content: 'Changed at the office.',
    });
    await office.database.table('reference').put({
      ...(await get(office, 'reference', 'reference-1')),
      id: 'reference-2',
      citationKey: 'new2020',
    });
    await editRecord(office, 'figure', 'figure-1', {
      deletedAt: '2026-01-02T00:00:00.000Z',
    });
    await editRecord(office, 'project', 'project-1', { name: 'Dust 2' });
    const bytes = await exportBytes(office);

    expect(await decisionsOf(home, bytes)).toEqual({
      'manuscriptSection:section-1': 'UPDATE',
      'reference:reference-2': 'ADD',
      'figure:figure-1': 'DELETE',
      'project:project-1': 'UPDATE',
    });
    const { result } = await importBytes(home, bytes);

    expect(result).toMatchObject({ added: 1, updated: 2, deleted: 1 });
    expect(await readAllRecords(home.database)).toEqual(
      await readAllRecords(office.database),
    );
    expect(await home.history.getHead('manuscript-1')).toBe(
      await office.history.getHead('manuscript-1'),
    );
  });

  it('tells open editors which records it changed, and only those', async () => {
    const { home, office } = await openPair();
    await editRecord(office, 'manuscriptSection', 'section-1', {
      content: 'Changed at the office.',
    });
    const bytes = await exportBytes(office);
    const listener = jest.fn();
    const unsubscribe = subscribeToWorkspaceChanges(
      home.database.name,
      listener,
    );
    await importBytes(home, bytes);
    unsubscribe();
    expect(listener.mock.calls).toEqual([
      [
        {
          databaseName: home.database.name,
          objectName: 'manuscriptSection',
          recordIds: ['section-1'],
        },
      ],
    ]);
  });

  it('keeps what only this side changed', async () => {
    const { home, office } = await openPair();
    const bytes = await exportBytes(office);
    await editRecord(home, 'manuscriptSection', 'section-1', {
      content: 'Changed at home.',
    });
    await editRecord(home, 'project', 'project-1', { name: 'Dust at home' });
    // Not exported since, so only the archive can tell what it used to be.
    expect(await decisionsOf(home, bytes)).toEqual({
      'manuscriptSection:section-1': 'KEEP',
      'project:project-1': 'KEEP',
    });
  });

  it('joins changes to different parts and remembers that it did', async () => {
    const { home, office } = await openPair();
    await editRecord(office, 'manuscriptSection', 'section-1', {
      content: 'Changed at the office.',
    });
    await editRecord(home, 'manuscriptSection', 'section-2', {
      content: 'Changed at home.',
    });
    await importBytes(home, await exportBytes(office));

    expect(await get(home, 'manuscriptSection', 'section-1')).toMatchObject({
      content: 'Changed at the office.',
    });
    expect(await get(home, 'manuscriptSection', 'section-2')).toMatchObject({
      content: 'Changed at home.',
    });
    const [merged] = await home.history.listSavePoints('manuscript-1');
    expect(merged.kind).toBe('AFTER_IMPORT');
    expect(merged.parentIds).toHaveLength(2);
    expect(merged.parentIds[1]).toBe(
      await office.history.getHead('manuscript-1'),
    );
    // Back at the office only the part changed at home is new.
    expect(await decisionsOf(office, await exportBytes(home))).toEqual({
      'manuscriptSection:section-2': 'UPDATE',
    });
  });

  describe('when both sides changed the same part', () => {
    const openConflict = async () => {
      const pair = await openPair();
      await editRecord(pair.office, 'manuscriptSection', 'section-1', {
        content: 'Changed at the office.',
      });
      await editRecord(pair.home, 'manuscriptSection', 'section-1', {
        content: 'Changed at home.',
      });
      return { ...pair, bytes: await exportBytes(pair.office) };
    };

    it('shows what differs and refuses to guess', async () => {
      const { home, bytes } = await openConflict();
      const before = await readAllRecords(home.database);
      const conflict = await review(home, bytes);
      expect(
        conflict.plan.entries.filter(({ decision }) => decision === 'ASK'),
      ).toHaveLength(1);
      expect(
        await loadBothVersions(home.database, conflict, {
          objectName: 'manuscriptSection',
          recordId: 'section-1',
        }),
      ).toMatchObject({
        mine: { content: 'Changed at home.' },
        theirs: { content: 'Changed at the office.' },
      });
      await expect(importBytes(home, bytes)).rejects.toThrow('Choose which');
      expect(await readAllRecords(home.database)).toEqual(before);
    });

    it.each([
      ['MINE' as const, ['Changed at home.']],
      ['THEIRS' as const, ['Changed at the office.']],
      ['BOTH' as const, ['Changed at home.', 'Changed at the office.']],
    ])('does as told: %s, and does not ask again', async (choice, texts) => {
      const { home, bytes } = await openConflict();
      await importBytes(home, bytes, choice);
      const contents = (
        await home.database
          .table('manuscriptSection')
          .orderBy('orderIndex')
          .toArray()
      ).map(({ content }) => content);
      expect(contents.filter((text) => text !== 'We measured it.')).toEqual(
        texts,
      );
      const again = await decisionsOf(home, bytes);
      expect(Object.values(again)).not.toContain('ASK');
      expect(Object.values(again)).not.toContain('UPDATE');
    });

    it('can put the paper back as it was before', async () => {
      const { home, bytes } = await openConflict();
      await importBytes(home, bytes, 'THEIRS');
      const points = await home.history.listSavePoints('manuscript-1');
      expect(points.map(({ kind }) => kind)).toEqual([
        'AFTER_IMPORT',
        'BEFORE_IMPORT',
        'EXPORT',
        'EXPORT',
      ]);
    });
  });

  it('keeps both papers apart when asked to', async () => {
    const { home, office } = await openPair();
    await editRecord(home, 'manuscript', 'manuscript-1', { name: 'Mine' });
    await editRecord(office, 'manuscript', 'manuscript-1', { name: 'Theirs' });
    await editRecord(office, 'manuscriptSection', 'section-1', {
      content: 'Changed at the office.',
    });
    await importBytes(home, await exportBytes(office), 'BOTH');
    const papers = await home.database.table('manuscript').toArray();
    expect(papers.map(({ name }) => name).sort()).toEqual([
      'Mine',
      'Theirs (imported copy)',
    ]);
    expect(await get(home, 'manuscriptSection', 'section-1')).toMatchObject({
      content: 'Dust travels far.',
    });
    const copy = papers.find(({ id }) => id !== 'manuscript-1');
    const sections = await home.database
      .table('manuscriptSection')
      .where('manuscriptId')
      .equals(copy.id)
      .toArray();
    expect(sections.map(({ content }) => content).sort()).toEqual([
      'Changed at the office.',
      'We measured it.',
    ]);
    expect(await home.history.listSavePoints(copy.id)).toHaveLength(1);
  });

  it('asks when one side deleted what the other edited, both ways', async () => {
    const { home, office } = await openPair();
    const deletedAt = '2026-01-02T00:00:00.000Z';
    await editRecord(office, 'manuscriptSection', 'section-1', { deletedAt });
    await editRecord(home, 'manuscriptSection', 'section-1', { content: 'A' });
    await editRecord(office, 'manuscriptSection', 'section-2', {
      content: 'B',
    });
    await editRecord(home, 'manuscriptSection', 'section-2', { deletedAt });
    await editRecord(office, 'project', 'project-1', { deletedAt });
    await editRecord(home, 'project', 'project-1', { name: 'C' });
    const bytes = await exportBytes(office);
    expect(await decisionsOf(home, bytes)).toEqual({
      'manuscriptSection:section-1': 'ASK',
      'manuscriptSection:section-2': 'ASK',
      'project:project-1': 'ASK',
    });
    await importBytes(home, bytes, 'THEIRS');
    expect(await get(home, 'manuscriptSection', 'section-1')).toMatchObject({
      deletedAt: expect.any(String),
    });
    expect(await get(home, 'manuscriptSection', 'section-2')).toMatchObject({
      content: 'B',
      deletedAt: null,
    });
  });

  it.each([
    ['MINE' as const, 'Dust travels far.', expect.any(String)],
    ['THEIRS' as const, 'Still writing.', null],
  ])(
    'asks when a paper was deleted here and a section of it edited there: %s',
    async (choice, content, deletedAt) => {
      const { home, office } = await openPair();
      await editRecord(home, 'manuscript', 'manuscript-1', {
        deletedAt: '2026-01-02T00:00:00.000Z',
      });
      await editRecord(office, 'manuscriptSection', 'section-1', {
        content: 'Still writing.',
      });
      const bytes = await exportBytes(office);
      expect(await decisionsOf(home, bytes)).toMatchObject({
        'manuscript:manuscript-1': 'ASK',
      });
      await importBytes(home, bytes, choice);
      expect(await get(home, 'manuscriptSection', 'section-1')).toMatchObject({
        content,
      });
      expect(await get(home, 'manuscript', 'manuscript-1')).toMatchObject({
        deletedAt,
      });
    },
  );

  it('asks when a paper was deleted there and a reviewer was answered here', async () => {
    const home = openWorkspace();
    const office = openWorkspace();
    const about = { ...PROJECT, manuscriptId: 'manuscript-1' };
    await writePaper(home.database, {
      ...buildPaper(),
      reviewerComment: [{ ...about, id: 'review-1', replyText: '' }],
      wordReview: [{ ...PROJECT, id: 'word-1', paperId: 'manuscript-1' }],
    });
    const { plan } = await review(office, await exportBytes(home));
    const groups = groupPlannedChanges(plan);
    expect(groups[0].title).not.toBe('Not part of a paper');
    expect(groups[0].entries.map(({ key }) => key)).toEqual(
      expect.arrayContaining(['reviewerComment:review-1', 'wordReview:word-1']),
    );

    await importBytes(office, await exportBytes(home));
    await editRecord(office, 'manuscript', 'manuscript-1', {
      deletedAt: '2026-01-02T00:00:00.000Z',
    });
    await editRecord(home, 'reviewerComment', 'review-1', {
      replyText: 'We agree.',
    });
    expect(await decisionsOf(home, await exportBytes(office))).toMatchObject({
      'manuscript:manuscript-1': 'ASK',
      'reviewerComment:review-1': 'KEEP',
    });
  });

  it('asks about a paper with the same id and no shared save point', async () => {
    const home = openWorkspace();
    const office = openWorkspace();
    await writePaper(home.database, buildPaper());
    await writePaper(office.database, buildPaper());
    await editRecord(office, 'manuscriptSection', 'section-1', {
      content: 'Other text.',
    });
    const { plan } = await review(home, await exportBytes(office));
    expect(plan.entries.filter(({ decision }) => decision === 'ASK')).toEqual([
      expect.objectContaining({
        key: 'manuscriptSection:section-1',
        hasNoSharedVersion: true,
      }),
    ]);
  });

  describe('when save points were removed to free space', () => {
    it('compares with the nearest one that both still have', async () => {
      const { home, office } = await openPair();
      // The same three steps on both sides; the middle one is then removed.
      await editRecord(office, 'manuscriptSection', 'section-1', {
        content: 'Step two.',
      });
      await importBytes(home, await exportBytes(office));
      const middle = (await home.history.getHead('manuscript-1')) as string;
      await editRecord(office, 'manuscriptSection', 'section-2', {
        content: 'Office step three.',
      });
      const officeBytes = await exportBytes(office);
      await editRecord(home, 'reference', 'reference-1', { name: 'At home' });
      await exportBytes(home);
      await home.history.removeAutomaticSavePoints([middle]);
      await office.history.removeAutomaticSavePoints([middle]);

      // The archive written before the removal still knows the middle one.
      expect(await decisionsOf(home, officeBytes)).toEqual({
        'manuscriptSection:section-2': 'UPDATE',
        'reference:reference-1': 'KEEP',
      });
      // Without it, the first one is the base. Section 1 is equal on both
      // sides, so it needs no answer.
      const later = await exportBytes(office);
      expect(await decisionsOf(home, later)).toEqual({
        'manuscriptSection:section-2': 'UPDATE',
        'reference:reference-1': 'KEEP',
      });
      await importBytes(home, later);
      expect(await home.history.getSavePoint(middle)).toBeUndefined();
      expect(
        (await home.history.listRemovedSavePoints('manuscript-1')).map(
          ({ id }) => id,
        ),
      ).toEqual([middle]);
    });

    it('asks when no shared one is left', async () => {
      const { home, office } = await openPair();
      const [first] = await home.history.listSavePoints('manuscript-1');
      for (const [workspace, text] of [
        [home, 'Home.'],
        [office, 'Office.'],
      ] as const) {
        await editRecord(workspace, 'manuscriptSection', 'section-1', {
          content: text,
        });
        await exportBytes(workspace);
        await workspace.history.removeAutomaticSavePoints([first.id]);
      }
      expect(await decisionsOf(home, await exportBytes(office))).toEqual({
        'manuscriptSection:section-1': 'ASK',
      });
    });
  });

  it('takes edits to a built-in journal nobody touched here', async () => {
    const [seed] = getResearchStarterRecords().journalTemplate;
    const home = openWorkspace();
    const office = openWorkspace();
    for (const { database } of [home, office]) {
      await database.table('journalTemplate').put(seed);
    }
    await editRecord(office, 'journalTemplate', seed.id, { name: 'My AMT' });
    expect(await decisionsOf(home, await exportBytes(office))).toEqual({
      [`journalTemplate:${seed.id}`]: 'UPDATE',
    });
    expect(await decisionsOf(office, await exportBytes(home))).toEqual({
      [`journalTemplate:${seed.id}`]: 'KEEP',
    });
  });

  it('stops when something was edited during the review', async () => {
    const { home, office } = await openPair();
    await editRecord(office, 'manuscriptSection', 'section-1', {
      content: 'Changed at the office.',
    });
    await editRecord(office, 'project', 'project-1', { name: 'Office' });
    const reviewed = await review(home, await exportBytes(office));
    await editRecord(home, 'manuscriptSection', 'section-1', {
      content: 'Typed just now.',
    });
    const before = await readAllRecords(home.database);
    await expect(
      applyWorkspaceImport({
        stores: home,
        review: reviewed,
        choices: new Map(),
        sourceName: 'test.zip',
      }),
    ).rejects.toThrow('nothing was imported');
    expect(await readAllRecords(home.database)).toEqual(before);
  });
});
