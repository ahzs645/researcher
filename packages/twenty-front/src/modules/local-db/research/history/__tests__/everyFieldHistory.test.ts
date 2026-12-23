import {
  buildEveryField,
  openTestWorkspace,
  type TestWorkspace,
} from '@/local-db/research/workspace-archive/__tests__/workspaceTestEnvironment';

import { type DataSourceRecord } from 'twenty-shared/data-source';

import { comparePapers } from '@/local-db/research/history/researchHistoryCompare';
import { readPaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import { restoreSavePoint } from '@/local-db/research/history/researchHistoryRestore';
import {
  createSavePoint,
  loadSavePointRecords,
} from '@/local-db/research/history/researchHistorySavePoints';

const PAPER = 'manuscript-0000-0';
const DATASET = 'dataset-0000-0';
const OWN_FIELDS = new Set([
  'id',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'createdBy',
  'updatedBy',
  'position',
  'manuscriptId',
  'sectionId',
  'datasetId',
]);

describe('a paper with a value in every field', () => {
  let workspace: TestWorkspace;

  beforeEach(async () => {
    workspace = openTestWorkspace('every-field-history');
    const every = buildEveryField();
    const { database } = workspace;
    await database.table('manuscript').put({
      ...every.manuscript[0],
      targetJournalId: null,
      // Points at the data, so that they are kept with the paper.
      namedValues: JSON.stringify([
        {
          name: 'n',
          source: { kind: 'DATASET', datasetId: DATASET, statistic: 'COUNT' },
          result: 2,
        },
      ]),
      optionalGroups: '[{"key":"aside","name":"Set aside","isOn":false}]',
    });
    for (const objectName of [
      'manuscriptSection',
      'figure',
      'reference',
      'manuscriptComment',
      'submissionRound',
      'reviewerComment',
    ]) {
      await database
        .table(objectName)
        .put({ ...every[objectName][0], manuscriptId: PAPER });
    }
    await database.table('dataset').put(every.dataset[0]);
  });
  afterEach(async () => {
    await workspace.database.delete();
    workspace.close();
  });

  const save = async () =>
    (
      await createSavePoint({
        store: workspace.history,
        manuscriptId: PAPER,
        paperRecords: await readPaperRecords(workspace.database, PAPER),
        kind: 'MANUAL',
        message: '',
      })
    ).savePoint;

  it('is kept, compared and put back whole', async () => {
    const { database, history } = workspace;
    const before = await readPaperRecords(database, PAPER);
    const savePoint = await save();
    const saved = await loadSavePointRecords(history, savePoint);
    expect(saved.dataset).toHaveLength(1);
    expect(saved).not.toHaveProperty('reviewerComment');

    const changed: string[] = [];
    for (const objectName of [
      'manuscript',
      'manuscriptSection',
      'figure',
      'reference',
      'manuscriptComment',
    ]) {
      const [record] = before[objectName];
      const texts = Object.entries(record).filter(
        ([name, value]) =>
          typeof value === 'string' &&
          !OWN_FIELDS.has(name) &&
          !/Id$/.test(name),
      );
      changed.push(...texts.map(([name]) => `${objectName}.${name}`));
      await database.table(objectName).update(record.id, {
        ...Object.fromEntries(texts.map(([name]) => [name, ''])),
        updatedAt: '2026-05-01T00:00:00.000Z',
      });
    }
    for (const field of [
      'manuscript.namedValues',
      'manuscript.optionalGroups',
      'manuscript.contributorDetails',
      'manuscript.researchAssets',
      'manuscriptSection.refKey',
      'manuscriptSection.optionalGroup',
      'figure.dataLinks',
      'figure.optionalGroup',
      'reference.optionalGroup',
      'manuscriptComment.body',
    ]) {
      expect(changed).toContain(field);
    }
    await database.table('reviewerComment').update('reviewercomment-0000-0', {
      replyText: 'Written since.',
    });

    const compared = comparePapers(
      saved,
      await readPaperRecords(database, PAPER),
    ).groups.flatMap(({ objectName, changes }) =>
      changes.flatMap(({ fields }) =>
        fields.map(({ field }) => `${objectName}.${field}`),
      ),
    );
    // How a comment is tied to its words is restored, but tells a reader
    // nothing: its passage is shown instead.
    expect(changed.filter((field) => !compared.includes(field))).toEqual([
      'manuscriptComment.anchorObject',
      'manuscriptComment.anchorField',
      'manuscriptComment.anchorBefore',
      'manuscriptComment.anchorAfter',
      'manuscriptComment.sourceKey',
    ]);

    const result = await restoreSavePoint({
      database,
      store: history,
      savePoint,
      scope: { kind: 'PAPER' },
      beforeMessage: 'Before',
      afterMessage: 'After',
    });
    expect(result.status).toBe('RESTORED');
    const plain = (records: Record<string, DataSourceRecord[]>) =>
      Object.fromEntries(
        Object.entries(records).map(([objectName, parts]) => [
          objectName,
          parts.map(({ updatedAt: _updatedAt, ...part }) => part),
        ]),
      );
    expect(plain(await readPaperRecords(database, PAPER))).toEqual(
      plain(before),
    );
    // What reviewers were answered since stays as it is.
    expect(
      (await database.table('reviewerComment').get('reviewercomment-0000-0'))
        .replyText,
    ).toBe('Written since.');
  });
});
