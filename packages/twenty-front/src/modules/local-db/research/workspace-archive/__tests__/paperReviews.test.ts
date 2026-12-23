import {
  buildPaper,
  createClock,
  exportBytes,
  importBytes,
  openTestWorkspace,
  type TestWorkspace,
  writePaper,
} from './workspaceTestEnvironment';

import { strFromU8, unzipSync, zipSync } from 'fflate';

import { readPaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import { restoreSavePoint } from '@/local-db/research/history/researchHistoryRestore';
import { createSavePoint } from '@/local-db/research/history/researchHistorySavePoints';
import { addPortableResearchPaperFiles } from '@/local-db/research/manuscript/manuscriptPortableZip';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import {
  describePaper,
  preparePaperZipExport,
} from '@/local-db/research/workspace-archive/paperZipExport';
import { matchPaperZip } from '@/local-db/research/workspace-archive/paperZipHistory';
import { buildIncomingPaper } from '@/local-db/research/workspace-archive/paperZipIncoming';
import { readPaperZip } from '@/local-db/research/workspace-archive/paperZipRead';
import { PAPER_REVIEWS_FILENAME } from '@/local-db/research/workspace-archive/paperZipReviews';
import {
  applyWorkspaceImport,
  reviewWorkspaceImport,
} from '@/local-db/research/workspace-archive/workspaceImport';
import { byteSourceFromBytes } from '@/local-db/research/workspace-archive/workspaceZipReader';

const PAPER = 'manuscript-1';
const now = createClock('2026-03-01T00:00:00.000Z');
const ROUND = {
  id: 'round-1',
  name: 'First journal, first submission',
  journalName: 'First journal',
  stage: 'FIRST_SUBMISSION',
  decision: 'MAJOR_REVISION',
  savePointId: 'a'.repeat(64),
  files: '[{"name":"paper.pdf","bytes":3,"sha256":"abc"}]',
  orderIndex: 0,
  manuscriptId: PAPER,
  createdAt: '2026-01-05T00:00:00.000Z',
};
const COMMENT = {
  id: 'comment-1',
  name: 'Reviewer 1, comment 1',
  reviewer: 'Reviewer 1',
  commentNumber: 1,
  commentText: 'A confidential remark.',
  replyText: 'An answer.',
  status: 'DRAFTED',
  hasNoChange: false,
  orderIndex: 0,
  manuscriptId: PAPER,
  submissionRoundId: 'round-1',
  createdAt: '2026-01-06T00:00:00.000Z',
};

const open: TestWorkspace[] = [];
const openWorkspace = (): TestWorkspace => {
  const workspace = openTestWorkspace(
    `paper-reviews-${Math.random().toString(36).slice(2)}`,
  );
  open.push(workspace);
  return workspace;
};
const openReviewedPaper = async () => {
  const workspace = openWorkspace();
  await writePaper(workspace.database, buildPaper());
  await workspace.database.table('submissionRound').put(ROUND);
  await workspace.database.table('reviewerComment').put(COMMENT);
  return workspace;
};
afterEach(() => {
  open.splice(0).forEach((workspace) => workspace.close());
});

const exportPaper = async (
  { database, history }: TestWorkspace,
  includesReviews: boolean,
): Promise<Uint8Array> => {
  const { source, addReviewFiles } = await preparePaperZipExport({
    database,
    history,
    manuscriptId: PAPER,
  });
  if (source.records === undefined) throw new Error('No records');
  const described = describePaper(source.records);
  const files: Record<string, Uint8Array> = {};
  addPortableResearchPaperFiles(
    files,
    source,
    described.exportStyle as JournalStyle,
    described.submissionMaterials,
  );
  if (includesReviews) await addReviewFiles(files);
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, bytes]) => [
        path,
        Uint8Array.from(bytes),
      ]),
    ),
  );
};

const importPaper = async (
  workspace: TestWorkspace,
  bytes: Uint8Array,
  target: 'UPDATE' | 'NEW',
) => {
  const { database, history } = workspace;
  const zip = await readPaperZip(byteSourceFromBytes(bytes));
  const incoming = await buildIncomingPaper({
    zip,
    target:
      target === 'NEW'
        ? { kind: 'NEW' }
        : {
            kind: 'UPDATE',
            manuscriptId: PAPER,
            matches: (
              await matchPaperZip({
                zip,
                manuscriptId: PAPER,
                database,
                history,
              })
            ).matches,
          },
    sourceName: 'paper.zip',
    database,
    history,
    now,
  });
  const review = await reviewWorkspaceImport(workspace, incoming);
  return applyWorkspaceImport({
    stores: workspace,
    review,
    choices: new Map(),
    sourceName: 'paper.zip',
    now,
  });
};

describe('submissions and reviews of a paper', () => {
  it('stay out of a paper’s ZIP unless they are chosen', async () => {
    const workspace = await openReviewedPaper();
    const files = unzipSync(await exportPaper(workspace, false));
    expect(Object.keys(files)).not.toContain(PAPER_REVIEWS_FILENAME);
    const everything = Object.values(files)
      .map((bytes) => strFromU8(bytes, true))
      .join('');
    expect(everything).not.toContain('confidential remark');
    expect(everything).not.toContain('First journal');
  });

  it('travel to another workspace when chosen, once', async () => {
    const source = await openReviewedPaper();
    const bytes = await exportPaper(source, true);
    const other = openWorkspace();
    await importPaper(other, bytes, 'NEW');
    await importPaper(other, bytes, 'UPDATE');
    expect(await other.database.table('submissionRound').toArray()).toEqual([
      expect.objectContaining(ROUND),
    ]);
    expect(await other.database.table('reviewerComment').toArray()).toEqual([
      expect.objectContaining(COMMENT),
    ]);
  });

  it('get ids of their own in a copy of the paper', async () => {
    const workspace = await openReviewedPaper();
    const { manuscriptId } = await importPaper(
      workspace,
      await exportPaper(workspace, true),
      'NEW',
    );
    const comments = await workspace.database
      .table('reviewerComment')
      .toArray();
    const rounds = await workspace.database.table('submissionRound').toArray();
    expect(comments).toHaveLength(2);
    const copy = comments.find(({ id }) => id !== COMMENT.id);
    expect(copy.manuscriptId).toBe(manuscriptId);
    expect(copy.submissionRoundId).toBe(
      rounds.find(({ id }) => id !== ROUND.id).id,
    );
  });

  it('are not touched by a ZIP that does not mention them', async () => {
    const workspace = await openReviewedPaper();
    const bytes = await exportPaper(workspace, false);
    await importPaper(workspace, bytes, 'UPDATE');
    expect(
      await workspace.database.table('reviewerComment').get(COMMENT.id),
    ).toEqual(COMMENT);
  });

  it('are always in the workspace archive', async () => {
    const workspace = await openReviewedPaper();
    const other = openWorkspace();
    await importBytes(other, await exportBytes(workspace));
    expect(
      await other.database.table('submissionRound').get(ROUND.id),
    ).toMatchObject(ROUND);
    expect(
      await other.database.table('reviewerComment').get(COMMENT.id),
    ).toMatchObject(COMMENT);
  });

  it('stay when the paper goes back to an older version', async () => {
    const workspace = await openReviewedPaper();
    const { database, history } = workspace;
    const { savePoint } = await createSavePoint({
      store: history,
      manuscriptId: PAPER,
      paperRecords: await readPaperRecords(database, PAPER),
      kind: 'MANUAL',
      message: 'Sent',
    });
    expect(savePoint.records.submissionRound).toBeUndefined();
    await database.table('reviewerComment').put({ ...COMMENT, id: 'later' });
    await database.table('manuscript').update(PAPER, { name: 'Changed title' });
    await restoreSavePoint({
      database,
      store: history,
      savePoint,
      scope: { kind: 'PAPER' },
      beforeMessage: 'Before',
      afterMessage: 'After',
    });
    expect((await database.table('manuscript').get(PAPER)).name).not.toBe(
      'Changed title',
    );
    expect(await database.table('reviewerComment').count()).toBe(2);
    expect(await database.table('submissionRound').get(ROUND.id)).toEqual(
      ROUND,
    );
  });
});
