/** @jest-environment node */
import '@/local-db/research/history/__tests__/historyTestEnvironment';

import Dexie from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  PAPER_OBJECT_NAMES,
  readPaperRecords,
} from '@/local-db/research/history/researchHistoryPaperRecords';
import { createSavePoint } from '@/local-db/research/history/researchHistorySavePoints';
import { restoreSavePoint } from '@/local-db/research/history/researchHistoryRestore';
import {
  createResearchHistoryStore,
  type PersistentResearchHistoryStore,
} from '@/local-db/research/history/researchHistoryStore';
import {
  buildManuscriptBundle,
  type BuildBundleInput,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { applyReview } from '@/local-db/research/word-review/applyReview';
import { listComments } from '@/local-db/research/word-review/comments/commentStore';
import { receiveWordFile } from '@/local-db/research/word-review/receiveWordFile';
import {
  changeDecisions,
  saveSentCopy,
} from '@/local-db/research/word-review/reviewStore';
import { type ReviewItem } from '@/local-db/research/word-review/wordReviewTypes';

import {
  cut,
  deleted,
  editFile,
  inserted,
  INTRODUCTION,
  paper,
  printPaper,
  run,
  sendPaper,
  type SentPaper,
  withComments,
} from './wordReviewFixture';

const stamp = {
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
};
let database: Dexie;
let history: PersistentResearchHistoryStore;
let sent: SentPaper;
let testCount = 0;

const recordsOf = ({
  manuscript,
  sections,
  figures,
  references,
}: BuildBundleInput) =>
  ({
    manuscript: [manuscript],
    manuscriptSection: sections,
    figure: figures,
    reference: references,
  }) as unknown as Record<string, DataSourceRecord[]>;

beforeEach(async () => {
  testCount += 1;
  database = new Dexie(`apply-review-${testCount}`);
  database
    .version(1)
    .stores(
      Object.fromEntries(
        [...PAPER_OBJECT_NAMES, 'wordReview'].map((objectName) => [
          objectName,
          '&id, manuscriptId, deletedAt',
        ]),
      ),
    );
  history = createResearchHistoryStore(`apply-review-history-${testCount}`);
  for (const [objectName, records] of Object.entries(recordsOf(paper))) {
    await database.table(objectName).bulkPut(
      records.map((record) => ({
        ...stamp,
        ...record,
        manuscriptId: 'paper',
      })),
    );
  }
  sent = await sendPaper();
  await saveSentCopy(database, sent.sentCopy);
});
afterEach(() => {
  database.close();
  history.close();
});

const introduction = async (): Promise<string> =>
  (await database.table('manuscriptSection').get('intro')).content;

const receive = (bytes: Uint8Array, fileName = 'paper from Robin.docx') =>
  receiveWordFile({
    bytes,
    fileName,
    bundle: buildManuscriptBundle(paper),
    database,
    history,
  });

const accept = (reviewId: string, items: ReviewItem[]) =>
  changeDecisions(
    database,
    reviewId,
    Object.fromEntries(
      items.map(({ id }) => [id, { state: 'ACCEPTED' as const }]),
    ),
  );

const apply = (reviewId: string) =>
  applyReview({
    database,
    store: history,
    manuscriptId: 'paper',
    reviewId,
  });

const FIRST: Array<[string, string]> = [
  ['Cities', cut('', deleted('Cities') + inserted(run('Towns')), '')],
];
const SECOND: Array<[string, string]> = [
  [
    'each year',
    cut(
      '',
      deleted('each', 'Kit Marsh') + inserted(run('every'), 'Kit Marsh'),
      ' year',
    ),
  ],
  [
    'Cities',
    cut(
      '',
      deleted('Cities', 'Kit Marsh') + inserted(run('Villages'), 'Kit Marsh'),
      '',
    ),
  ],
];

it('leaves the paper as it was when nothing is accepted', async () => {
  const before = await readPaperRecords(database, 'paper');
  const { review } = await receive(editFile(sent.file, FIRST));
  await changeDecisions(database, review.id, {
    [review.file.items[0].id]: { state: 'REJECTED' },
  });
  expect(await apply(review.id)).toEqual({ status: 'NOTHING_ACCEPTED' });
  expect(await readPaperRecords(database, 'paper')).toEqual(before);
  expect(await history.listSavePoints('paper')).toEqual([]);
});

it('puts the accepted changes in, between two save points', async () => {
  const { review } = await receive(editFile(sent.file, FIRST));
  await accept(review.id, review.file.items);
  const result = await apply(review.id);
  expect(result).toMatchObject({ status: 'APPLIED', changeCount: 1 });
  expect(await introduction()).toBe(INTRODUCTION.replace('Cities', 'Towns'));
  const savePoints = await history.listSavePoints('paper');
  expect(savePoints.map(({ kind }) => kind)).toEqual([
    'AFTER_IMPORT',
    'BEFORE_IMPORT',
  ]);
  // The save point before brings everything back.
  await restoreSavePoint({
    database,
    store: history,
    savePoint: savePoints[1],
    scope: { kind: 'PAPER' },
    beforeMessage: '',
    afterMessage: '',
  });
  expect(await introduction()).toBe(INTRODUCTION);
});

it('finds the review again when the same file is opened again', async () => {
  const file = editFile(sent.file, FIRST);
  const { review } = await receive(file);
  await accept(review.id, review.file.items);
  const again = await receive(file, 'renamed.docx');
  expect(again.isKnown).toBe(true);
  expect(again.review.id).toBe(review.id);
  expect(Object.values(again.review.decisions)).toEqual([
    { state: 'ACCEPTED' },
  ]);
});

it('takes in two reviewers’ files made from one version', async () => {
  const first = (await receive(editFile(sent.file, FIRST))).review;
  await accept(first.id, first.file.items);
  await apply(first.id);
  const second = (await receive(editFile(sent.file, SECOND), 'Kit.docx'))
    .review;
  await accept(second.id, second.file.items);
  const result = await apply(second.id);
  // Both changed “Cities”, so that one waits for a choice.
  expect(result).toMatchObject({ status: 'APPLIED', changeCount: 1 });
  expect(result.status === 'APPLIED' && result.waiting).toHaveLength(1);
  expect(await introduction()).toBe(
    INTRODUCTION.replace('Cities', 'Towns').replace('each year', 'every year'),
  );
  const [waiting] = result.status === 'APPLIED' ? result.waiting : [];
  await changeDecisions(database, second.id, {
    [waiting]: { state: 'ACCEPTED', text: 'Towns and villages', mine: 'Towns' },
  });
  expect(await apply(second.id)).toMatchObject({ changeCount: 1, waiting: [] });
  expect(await introduction()).toContain('. Towns and villages add more');
});

describe('comments', () => {
  const withRemarks = (sentFile: Uint8Array) =>
    withComments(
      editFile(sentFile, [
        [
          'Cities',
          cut(
            '',
            `<w:commentRangeStart w:id="4"/>${run('Cities')}<w:commentRangeEnd w:id="4"/><w:r><w:commentReference w:id="4"/></w:r>`,
            '',
          ),
        ],
        [
          'each year',
          cut('', deleted('each') + inserted(run('every single')), ' year'),
        ],
      ]),
      [{ id: 4, text: 'Which ones?' }],
    );

  it('ties a comment to its words in the paper as it is afterwards', async () => {
    const { review } = await receive(withRemarks(sent.file));
    await accept(review.id, review.file.items);
    expect(await apply(review.id)).toMatchObject({
      changeCount: 1,
      commentCount: 1,
    });
    const [comment] = await listComments(database, 'paper');
    expect(comment).toMatchObject({
      body: 'Which ones?',
      authorName: 'Robin Vale',
      quote: 'Cities',
      anchorObject: 'manuscriptSection',
      anchorRecordId: 'intro',
      isResolved: false,
    });
  });

  it('adds a comment once, also from another file', async () => {
    const { review } = await receive(withRemarks(sent.file));
    await accept(review.id, review.file.items);
    await apply(review.id);
    const other = (
      await receive(
        editFile(withRemarks(sent.file), [['Samples stayed', 'Samples were']]),
        'later.docx',
      )
    ).review;
    await accept(
      other.id,
      other.file.items.filter(({ kind }) => kind === 'COMMENT'),
    );
    await apply(other.id);
    expect(await listComments(database, 'paper')).toHaveLength(1);
  });
});

describe('a file without a known sent copy', () => {
  it('is compared with the paper as it is', async () => {
    const plain = editFile(printPaper(), [['Cities add', 'Towns add']]);
    const { review } = await receive(plain, 'old.docx');
    expect(review.file.basis).toBe('CURRENT_PAPER');
    const changes = review.file.items.filter(
      ({ splices }) => splices.length > 0,
    );
    expect(changes).toMatchObject([
      {
        removed: 'Cities',
        added: 'Towns',
        caution: { kind: 'UNCERTAIN_SIDE' },
      },
    ]);
  });

  it('is turned away when it is about something else', async () => {
    const other = printPaper(
      ['Boats float.', 'Rivers run to the sea.', 'The end.']
        .map((text) => `<w:p>${run(text)}</w:p>`)
        .join(''),
    );
    await expect(receive(other, 'boats.docx')).rejects.toThrow(
      'little in common',
    );
  });

  it('is turned away when it is no Word file', async () => {
    await expect(
      receive(new TextEncoder().encode('hello'), 'x.docx'),
    ).rejects.toThrow('not a Word file');
  });
});

it('reads a file that came from elsewhere by the numbers of its own save point', async () => {
  const numbered = (text: string) => ({
    namedValues: JSON.stringify([
      { name: 'mean_zinc', source: { kind: 'TYPED', text } },
    ]),
  });
  await database.table('manuscript').update('paper', numbered('3.2'));
  const { savePoint } = await createSavePoint({
    store: history,
    manuscriptId: 'paper',
    paperRecords: await readPaperRecords(database, 'paper'),
    kind: 'EXPORT',
    message: 'Exported as Word',
  });
  const { file } = await sendPaper(paper, { savePointId: savePoint.id });
  await database.table('manuscript').update('paper', numbered('9.9'));
  await database.table('wordReview').clear();

  const { review } = await receiveWordFile({
    bytes: file,
    fileName: 'paper.docx',
    bundle: buildManuscriptBundle({
      ...paper,
      manuscript: { ...paper.manuscript, ...numbered('9.9') },
    }),
    database,
    history,
  });
  expect(review.file.basis).toBe('SAVE_POINT');
  expect(
    review.file.items.filter(({ added, removed }) =>
      /3\.2|9\.9/.test(added + removed),
    ),
  ).toEqual([]);
});

it('names the paper a file was really made from', async () => {
  await saveSentCopy(database, {
    ...sent.sentCopy,
    id: 'abcdef',
    manuscriptId: 'other',
  });
  await database
    .table('manuscript')
    .add({ ...stamp, id: 'other', name: 'On boats' });
  const { file } = await sendPaper({
    ...paper,
    manuscript: { id: 'other', name: paper.manuscript.name },
  });
  const otherCopy = await sendPaper({
    ...paper,
    manuscript: { id: 'other', name: paper.manuscript.name },
  });
  await saveSentCopy(database, otherCopy.sentCopy);
  await expect(receive(file)).rejects.toThrow('On boats');
});
