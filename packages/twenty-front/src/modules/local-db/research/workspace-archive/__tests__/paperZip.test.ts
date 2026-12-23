import {
  buildEveryField,
  buildPaper,
  createClock,
  editRecord,
  openTestWorkspace,
  PNG_DATA_URL,
  readAllRecords,
  type TestWorkspace,
  writePaper,
} from './workspaceTestEnvironment';

import { existsSync, readFileSync } from 'node:fs';

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { parsePortableResearchPaperManifest } from '@/local-db/research/manuscript/manuscriptPortableManifest';
import {
  addPortableResearchPaperFiles,
  readPortableResearchPaperZip,
} from '@/local-db/research/manuscript/manuscriptPortableZip';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import { RESEARCH_OBJECT_SPECS } from '@/local-db/research/researchObjectModel';
import {
  describePaper,
  preparePaperZipExport,
} from '@/local-db/research/workspace-archive/paperZipExport';
import {
  addComment,
  listComments,
} from '@/local-db/research/word-review/comments/commentStore';
import { matchPaperZip } from '@/local-db/research/workspace-archive/paperZipHistory';
import {
  buildIncomingPaper,
  type PaperZipTarget,
} from '@/local-db/research/workspace-archive/paperZipIncoming';
import { readPaperZip } from '@/local-db/research/workspace-archive/paperZipRead';
import {
  applyWorkspaceImport,
  reviewWorkspaceImport,
} from '@/local-db/research/workspace-archive/workspaceImport';
import {
  countDecisions,
  type MergeChoice,
} from '@/local-db/research/workspace-archive/workspaceMergePlan';
import { byteSourceFromBytes } from '@/local-db/research/workspace-archive/workspaceZipReader';

const open: TestWorkspace[] = [];
let sequence = 0;
const openWorkspace = (): TestWorkspace => {
  sequence += 1;
  const workspace = openTestWorkspace(`paper-zip-${sequence}`);
  open.push(workspace);
  return workspace;
};
afterEach(() => {
  open.splice(0).forEach((workspace) => workspace.close());
});

const now = createClock('2026-03-01T00:00:00.000Z');

const exportPaper = async (
  { database, history }: TestWorkspace,
  manuscriptId = 'manuscript-1',
  includeHistory = false,
  includesComments = false,
): Promise<Uint8Array> => {
  const { source, addHistoryFiles } = await preparePaperZipExport({
    database,
    history,
    manuscriptId,
    includesComments,
  });
  const files: Record<string, Uint8Array> = {};
  const { records } = source;
  if (records === undefined) throw new Error('No records');
  const { exportStyle, submissionMaterials } = describePaper(records);
  addPortableResearchPaperFiles(
    files,
    source,
    exportStyle as JournalStyle,
    submissionMaterials,
  );
  if (includeHistory) await addHistoryFiles(files);
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, bytes]) => [
        path,
        Uint8Array.from(bytes),
      ]),
    ),
  );
};

const review = async (
  workspace: TestWorkspace,
  bytes: Uint8Array,
  target: PaperZipTarget | 'UPDATE' | 'NEW',
  manuscriptId = 'manuscript-1',
) => {
  const zip = await readPaperZip(byteSourceFromBytes(bytes));
  const { database, history } = workspace;
  return reviewWorkspaceImport(
    workspace,
    await buildIncomingPaper({
      zip,
      target:
        target === 'NEW'
          ? { kind: 'NEW' }
          : target === 'UPDATE'
            ? {
                kind: 'UPDATE',
                manuscriptId,
                matches: (
                  await matchPaperZip({ zip, manuscriptId, database, history })
                ).matches,
              }
            : target,
      sourceName: 'paper.zip',
      database,
      history,
      now,
    }),
  );
};

const importPaper = async (
  workspace: TestWorkspace,
  bytes: Uint8Array,
  target: 'UPDATE' | 'NEW',
  {
    manuscriptId,
    choice,
  }: { manuscriptId?: string; choice?: MergeChoice } = {},
) => {
  const reviewed = await review(workspace, bytes, target, manuscriptId);
  const choices = new Map<string, MergeChoice>();
  for (const { key, decision } of reviewed.plan.entries) {
    if (decision === 'ASK' && choice !== undefined) choices.set(key, choice);
  }
  const result = await applyWorkspaceImport({
    stores: workspace,
    review: reviewed,
    choices,
    sourceName: 'paper.zip',
    now,
  });
  expect(result.historyError).toBeUndefined();
  return { reviewed, result };
};

const changesIn = ({ plan }: Awaited<ReturnType<typeof review>>) =>
  Object.fromEntries(
    plan.entries
      .filter(({ decision, theirs, manuscriptId }) =>
        decision === 'KEEP'
          ? theirs !== 'ABSENT' && manuscriptId !== undefined
          : decision !== 'SAME',
      )
      .map(({ key, decision }) => [key, decision]),
  );

const LEGACY_REMOVED = ['identity', 'linkedRecords'];

// The ZIP as a tool that knows nothing of ids would write it.
const asForeignZip = (
  bytes: Uint8Array,
  change: (manifest: Record<string, never>) => void = () => undefined,
) => {
  const files = unzipSync(bytes);
  const manifest = JSON.parse(strFromU8(files['research-paper.json']));
  LEGACY_REMOVED.forEach((key) => delete manifest[key]);
  manifest.exportStyle = {};
  manifest.submissionMaterials = {};
  change(manifest);
  files['research-paper.json'] = Uint8Array.from(
    strToU8(JSON.stringify(manifest)),
  );
  return zipSync(files);
};

const changeZip = (
  bytes: Uint8Array,
  change: (manifest: { metadata: Record<string, unknown> }) => void,
) => {
  const files = unzipSync(bytes);
  const manifest = JSON.parse(strFromU8(files['research-paper.json']));
  change(manifest);
  files['research-paper.json'] = Uint8Array.from(
    strToU8(JSON.stringify(manifest)),
  );
  return zipSync(files);
};

const paperOf = async ({ database }: TestWorkspace, id = 'manuscript-1') =>
  database.table('manuscript').get(id);
const partsOf = async (
  { database }: TestWorkspace,
  objectName: string,
  id: string,
): Promise<DataSourceRecord[]> =>
  (
    await database.table(objectName).where('manuscriptId').equals(id).toArray()
  ).filter(({ deletedAt }) => !deletedAt);

const optionOr = (objectName: string, record: DataSourceRecord) => {
  const fields =
    RESEARCH_OBJECT_SPECS.find(
      ({ nameSingular }) => nameSingular === objectName,
    )?.fields ?? [];
  for (const { name, type, options } of fields) {
    if (type === 'SELECT') record[name] = options?.[0].value;
  }
  return record;
};

describe('the ZIP of one paper', () => {
  it('carries every field of a paper to an empty workspace, linked data included', async () => {
    const home = openWorkspace();
    const laptop = openWorkspace();
    const every = buildEveryField();
    const id = 'manuscript-0000-0';
    const manuscript = optionOr('manuscript', {
      ...every.manuscript[0],
      targetJournalId: 'journaltemplate-0000-0',
      titlePageExtraLines: '["A thesis"]',
      exportStyleOverrides:
        '{"figureStyle":"{\\"fontSize\\":9}","citationMode":"NUMERIC"}',
    });
    await writePaper(home.database, {
      manuscript: [manuscript],
      manuscriptSection: [
        optionOr('manuscriptSection', every.manuscriptSection[0]),
      ],
      figure: [
        {
          ...optionOr('figure', every.figure[0]),
          imageSource: 'DATASET',
          // A key is one word, and the export trims it.
          refKey: 'fig-a',
          datasetId: 'dataset-0000-0',
          sectionId: 'manuscriptsection-0000-0',
        },
      ],
      reference: [optionOr('reference', every.reference[0])],
      journalTemplate: [every.journalTemplate[0]],
      dataset: [every.dataset[0]],
    });
    await importPaper(laptop, await exportPaper(home, id), 'NEW');

    const here = await readAllRecords(home.database);
    const there = await readAllRecords(laptop.database);
    // Who made a record, and its place in a list, belong to one workspace.
    const comparable = (records: DataSourceRecord[]) =>
      records.map(
        ({
          updatedAt: _updatedAt,
          updatedBy: _updatedBy,
          createdBy: _createdBy,
          position: _position,
          ...record
        }) =>
          Object.fromEntries(
            Object.entries(record).filter(([, value]) => value !== null),
          ),
      );
    for (const objectName of [
      'manuscript',
      'manuscriptSection',
      'figure',
      'reference',
      'journalTemplate',
      'dataset',
    ]) {
      expect([objectName, comparable(there[objectName])]).toEqual([
        objectName,
        comparable(here[objectName]),
      ]);
    }
  });

  it('updates the paper it came from, there and back, without its history inside', async () => {
    const home = openWorkspace();
    const laptop = openWorkspace();
    await writePaper(home.database, buildPaper());
    await importPaper(laptop, await exportPaper(home), 'NEW');
    expect(await paperOf(laptop)).toMatchObject({
      notes: 'Ask about figure 2',
    });

    await editRecord(laptop, 'manuscriptSection', 'section-1', {
      content: 'Written on the train.',
    });
    await editRecord(home, 'manuscriptSection', 'section-2', {
      content: 'Written at home.',
    });
    const back = await exportPaper(laptop);
    const reviewed = await review(home, back, 'UPDATE');
    expect(changesIn(reviewed)).toEqual({
      'manuscriptSection:section-1': 'UPDATE',
      'manuscriptSection:section-2': 'KEEP',
    });
    await importPaper(home, back, 'UPDATE');
    expect(
      (await partsOf(home, 'manuscriptSection', 'manuscript-1')).map(
        ({ content }) => content,
      ),
    ).toEqual(['Written on the train.', 'Written at home.']);

    // The same ZIP again changes nothing.
    expect(
      Object.values(changesIn(await review(home, back, 'UPDATE'))),
    ).not.toContain('UPDATE');
    // And the laptop only misses what was written at home.
    expect(
      changesIn(await review(laptop, await exportPaper(home), 'UPDATE')),
    ).toEqual({ 'manuscriptSection:section-2': 'UPDATE' });
  });

  it('carries the history when asked to', async () => {
    const home = openWorkspace();
    const laptop = openWorkspace();
    await writePaper(home.database, buildPaper());
    await exportPaper(home);
    await editRecord(home, 'figure', 'figure-1', { caption: 'New caption' });
    const bytes = await exportPaper(home, 'manuscript-1', true);
    // The image is in the ZIP once, for the paper and its history together.
    expect(
      Object.keys(unzipSync(bytes)).filter((path) => path.endsWith('.png')),
    ).toHaveLength(1);
    await importPaper(laptop, bytes, 'NEW');
    expect(await laptop.history.listSavePoints('manuscript-1')).toEqual(
      expect.arrayContaining(await home.history.listSavePoints('manuscript-1')),
    );
    expect(await laptop.history.getHead('manuscript-1')).toBe(
      await home.history.getHead('manuscript-1'),
    );
  });

  it('is still read by the format’s earlier reader', async () => {
    const home = openWorkspace();
    await writePaper(home.database, buildPaper());
    const manifest = readPortableResearchPaperZip(
      await exportPaper(home, 'manuscript-1', true),
    );
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.figures[0].imageUrl).toBe(PNG_DATA_URL);
  });

  it('asks when both sides changed a part, and can add a copy instead', async () => {
    const home = openWorkspace();
    const laptop = openWorkspace();
    await writePaper(home.database, buildPaper());
    await importPaper(laptop, await exportPaper(home), 'NEW');
    await editRecord(laptop, 'manuscriptSection', 'section-1', {
      content: 'A',
    });
    await editRecord(home, 'manuscriptSection', 'section-1', { content: 'B' });
    const back = await exportPaper(laptop);
    expect(changesIn(await review(home, back, 'UPDATE'))).toEqual({
      'manuscriptSection:section-1': 'ASK',
    });
    const { result } = await importPaper(home, back, 'NEW');
    expect(result.manuscriptId).not.toBe('manuscript-1');
    expect(
      (
        await partsOf(home, 'manuscriptSection', result.manuscriptId as string)
      ).map(({ content }) => content),
    ).toEqual(expect.arrayContaining(['A', 'We measured it.']));
    expect(await paperOf(home)).toMatchObject({ name: 'Aerosol optics' });
  });

  describe('without ids, from another tool', () => {
    it('is added once and updated afterwards', async () => {
      const source = openWorkspace();
      const home = openWorkspace();
      await writePaper(source.database, buildPaper());
      const first = asForeignZip(await exportPaper(source));
      const added = await importPaper(home, first, 'NEW');
      const manuscriptId = added.result.manuscriptId as string;
      expect(await partsOf(home, 'figure', manuscriptId)).toHaveLength(1);
      // New ids are random, so the order they are stored in is too.
      const [intro, methods] = (
        await partsOf(home, 'manuscriptSection', manuscriptId)
      ).sort(
        (first, second) => Number(first.orderIndex) - Number(second.orderIndex),
      );

      // Edited here, renamed here, deleted here; rebuilt outside.
      await editRecord(home, 'manuscriptSection', intro.id, {
        name: 'Background',
        content: 'My own words.',
      });
      await editRecord(home, 'manuscript', manuscriptId, { notes: 'Private' });
      const [reference] = await partsOf(home, 'reference', manuscriptId);
      await editRecord(home, 'reference', reference.id, {
        deletedAt: '2026-03-02T00:00:00.000Z',
      });
      const second = asForeignZip(await exportPaper(source), (manifest) => {
        const { sections } = manifest as unknown as {
          sections: Array<{ name: string; content: string }>;
        };
        sections[1].content = 'We measured it with care.';
        sections.push({
          ...sections[0],
          name: 'Results',
          content: 'It works.',
          key: 'section-3',
          orderIndex: 2,
        } as never);
      });
      const reviewed = await review(home, second, 'UPDATE', manuscriptId);
      expect(countDecisions(reviewed.plan.entries)).toMatchObject({
        ADD: 1,
        UPDATE: 1,
        ASK: 0,
        DELETE: 0,
      });
      expect(changesIn(reviewed)).toMatchObject({
        [`manuscriptSection:${methods.id}`]: 'UPDATE',
        [`manuscriptSection:${intro.id}`]: 'KEEP',
        [`reference:${reference.id}`]: 'KEEP',
      });
      await importPaper(home, second, 'UPDATE', { manuscriptId });
      expect(
        (await partsOf(home, 'manuscriptSection', manuscriptId))
          .map(({ name }) => name)
          .sort(),
      ).toEqual(['Background', 'Methods', 'Results']);
      expect(await paperOf(home, manuscriptId)).toMatchObject({
        notes: 'Private',
      });
    });

    it('does not take edits made here for changes, also after a ZIP that held them', async () => {
      const source = openWorkspace();
      const home = openWorkspace();
      await writePaper(source.database, buildPaper());
      const built = asForeignZip(await exportPaper(source));
      const added = await importPaper(home, built, 'NEW');
      const manuscriptId = added.result.manuscriptId as string;
      const [section] = await partsOf(home, 'manuscriptSection', manuscriptId);
      await editRecord(home, 'manuscriptSection', section.id, {
        content: 'My own words.',
      });
      // Its own ZIP comes back, changed elsewhere.
      const own = changeZip(
        await exportPaper(home, manuscriptId),
        (manifest) => {
          manifest.metadata.targetVenue = 'Another journal';
        },
      );
      await importPaper(home, own, 'UPDATE', { manuscriptId });
      expect(await paperOf(home, manuscriptId)).toMatchObject({
        targetVenue: 'Another journal',
      });

      const reviewed = await review(home, built, 'UPDATE', manuscriptId);
      expect(changesIn(reviewed)).toMatchObject({
        [`manuscriptSection:${section.id}`]: 'KEEP',
        [`manuscript:${manuscriptId}`]: 'KEEP',
      });
      expect(countDecisions(reviewed.plan.entries)).toMatchObject({
        UPDATE: 0,
        ASK: 0,
      });
    });

    it('asks about every difference the first time it meets a paper', async () => {
      const home = openWorkspace();
      await writePaper(home.database, buildPaper());
      const bytes = asForeignZip(await exportPaper(home), (manifest) => {
        const { sections, metadata } = manifest as unknown as {
          sections: Array<{ content: string }>;
          metadata: { title: string };
        };
        sections[0].content = 'Rebuilt.';
        metadata.title = 'Aerosol optics, revised';
      });
      expect(changesIn(await review(home, bytes, 'UPDATE'))).toEqual({
        'manuscript:manuscript-1': 'ASK',
        'manuscriptSection:section-1': 'ASK',
      });
      await importPaper(home, bytes, 'UPDATE', { choice: 'THEIRS' });
      // What the ZIP does not mention stays.
      expect(await paperOf(home)).toMatchObject({
        name: 'Aerosol optics, revised',
        targetJournalId: 'journal-1',
        submissionExtras: '{"a":1}',
        notes: 'Ask about figure 2',
      });
    });
  });

  it.each([
    [
      'text where a number belongs',
      (manifest: { sections: Array<Record<string, unknown>> }) => {
        manifest.sections[0].orderIndex = 'first';
      },
    ],
    [
      'an image that is not there',
      (manifest: { figures: Array<Record<string, unknown>> }) => {
        manifest.figures[0].imagePath = 'portable-assets/gone.png';
      },
    ],
    [
      'a newer version',
      (manifest: { schemaVersion?: number }) => {
        manifest.schemaVersion = 2;
      },
    ],
  ])('is refused for %s, with nothing written', async (_name, change) => {
    const home = openWorkspace();
    await writePaper(home.database, buildPaper());
    const bytes = asForeignZip(await exportPaper(home), change as never);
    const before = await readAllRecords(home.database);
    await expect(importPaper(home, bytes, 'NEW')).rejects.toThrow(
      'Nothing was imported.',
    );
    expect(await readAllRecords(home.database)).toEqual(before);
  });
});

// A real paper built by a script outside this repository. Checked where the
// file is present, by naming it in the environment.
const REAL_ZIP = process.env.RESEARCHER_PAPER_ZIP ?? '';
(existsSync(REAL_ZIP) ? describe : describe.skip)('a real paper', () => {
  it('is added, then found unchanged, then updated', async () => {
    const home = openWorkspace();
    const bytes = Uint8Array.from(readFileSync(REAL_ZIP));
    const { result } = await importPaper(home, bytes, 'NEW');
    const manuscriptId = result.manuscriptId as string;
    const sizes = [
      (await partsOf(home, 'manuscriptSection', manuscriptId)).length,
      (await partsOf(home, 'figure', manuscriptId)).length,
      (await partsOf(home, 'reference', manuscriptId)).length,
    ];
    // eslint-disable-next-line no-console
    console.log('sections, figures, references:', sizes);
    const again = await review(home, bytes, 'UPDATE', manuscriptId);
    expect(changesIn(again)).toEqual({});
    const files = unzipSync(bytes);
    const manifest = JSON.parse(strFromU8(files['research-paper.json']));
    manifest.sections[1].content += '\n\nOne more line.';
    manifest.figures[0].caption += ' Revised.';
    files['research-paper.json'] = Uint8Array.from(
      strToU8(JSON.stringify(manifest)),
    );
    const newer = await review(home, zipSync(files), 'UPDATE', manuscriptId);
    expect(countDecisions(newer.plan.entries)).toMatchObject({
      UPDATE: 2,
      ADD: 0,
      DELETE: 0,
      ASK: 0,
    });
  });

  it('should carry numbers, chart links, groups and their data', async () => {
    const source = openWorkspace();
    await writePaper(source.database, buildPaper());
    const stamp = { createdAt: '2026-01-01T00:00:00.000Z', deletedAt: null };
    await source.database.table('dataset').bulkPut([
      { ...stamp, id: 'linked', name: 'Linked', dataTable: 'a,b\n1,2' },
      { ...stamp, id: 'counted', name: 'Counted', dataTable: 'c\n5' },
      { ...stamp, id: 'other', name: 'Not used', dataTable: 'd\n6' },
    ]);
    const namedValues = JSON.stringify([
      {
        name: 'readings',
        source: { kind: 'DATASET', datasetId: 'counted', statistic: 'COUNT' },
        format: { rounding: 'PLAIN' },
        result: 1,
      },
    ]);
    const optionalGroups = JSON.stringify([
      { key: 'sulfate', name: 'Sulfate', isOn: false },
    ]);
    const dataLinks = JSON.stringify([
      { panel: 0, series: 0, datasetId: 'linked', x: 'a', y: 'b' },
    ]);
    const content =
      'We took {{readings}}.[[option:sulfate/note]][[with]] And sulfate.[[/option]]';
    await editRecord(source, 'manuscript', 'manuscript-1', {
      namedValues,
      optionalGroups,
    });
    await editRecord(source, 'manuscriptSection', 'section-1', {
      content,
      optionalGroup: 'sulfate',
    });
    await editRecord(source, 'figure', 'figure-1', {
      dataLinks,
      optionalGroup: 'sulfate',
    });

    const target = openWorkspace();
    await importPaper(target, await exportPaper(source), 'NEW');
    const read = async (objectName: string, id: string) =>
      target.database.table(objectName).get(id);
    expect(await read('manuscript', 'manuscript-1')).toMatchObject({
      namedValues,
      optionalGroups,
    });
    expect(await read('manuscriptSection', 'section-1')).toMatchObject({
      content,
      optionalGroup: 'sulfate',
    });
    expect(await read('figure', 'figure-1')).toMatchObject({
      dataLinks,
      optionalGroup: 'sulfate',
    });
    const { dataset } = await readAllRecords(target.database);
    expect(dataset.map(({ id }) => id)).toEqual(['counted', 'linked']);
    // The version received can be traced to its data as well.
    const [received] = await target.history.listSavePoints('manuscript-1');
    expect(Object.keys(received.records.dataset).sort()).toEqual([
      'counted',
      'linked',
    ]);
    // Bringing the same ZIP again finds nothing new.
    const again = await review(target, await exportPaper(source), 'UPDATE');
    expect(countDecisions(again.plan.entries)).toMatchObject({ ASK: 0 });
  });

  it('should put passages kept beside the text into their places', () => {
    const manifest = {
      format: 'researcher-manuscript',
      schemaVersion: 1,
      metadata: { title: 'A paper' },
      contributors: {},
      sections: [
        { key: 's', orderIndex: 0, content: 'One.[[option:a/b]] Two.' },
      ],
      figures: [],
      references: [],
      exportStyle: {},
      submissionMaterials: {},
      optionalPassages: { 'a/b': 'Kept aside.' },
    };
    expect(
      parsePortableResearchPaperManifest(JSON.stringify(manifest)).sections[0]
        .content,
    ).toBe('One.[[option:a/b]][[with]]Kept aside.[[/option]] Two.');
  });
});

describe('comments and the ZIP of one paper', () => {
  const commentOn = async ({ database }: TestWorkspace) => {
    const root = await addComment(database, {
      manuscriptId: 'manuscript-1',
      body: 'A private remark',
      authorName: 'Robin Vale',
      place: {
        field: {
          objectName: 'manuscriptSection',
          recordId: 'section-1',
          field: 'content',
        },
        text: 'Dust travels far.',
        passage: { start: 0, end: 4 },
      },
    });
    await addComment(database, {
      manuscriptId: 'manuscript-1',
      body: 'An answer',
      authorName: 'Kit Marsh',
      parentCommentId: root.id,
    });
  };

  it('leaves them out unless they were asked for', async () => {
    const home = openWorkspace();
    await writePaper(home.database, buildPaper());
    await commentOn(home);
    const text = JSON.stringify(
      Object.values(unzipSync(await exportPaper(home))).map((bytes) =>
        strFromU8(bytes),
      ),
    );
    expect(text).not.toContain('A private remark');
  });

  it('keeps the ones here when a ZIP says nothing about them', async () => {
    const home = openWorkspace();
    await writePaper(home.database, buildPaper());
    await commentOn(home);
    const zip = await exportPaper(home);
    await editRecord(home, 'manuscriptSection', 'section-2', {
      content: 'Changed since.',
    });
    const { reviewed } = await importPaper(home, zip, 'UPDATE');
    expect(
      reviewed.plan.entries
        .filter(({ objectName }) => objectName === 'manuscriptComment')
        .map(({ decision }) => decision),
    ).toEqual(['KEEP', 'KEEP']);
    expect(await listComments(home.database, 'manuscript-1')).toHaveLength(2);
  });

  it('brings them to another workspace, and changes nothing at home', async () => {
    const home = openWorkspace();
    const laptop = openWorkspace();
    await writePaper(home.database, buildPaper());
    await commentOn(home);
    const zip = await exportPaper(home, 'manuscript-1', false, true);
    expect(changesIn(await review(home, zip, 'UPDATE'))).toEqual({});
    await importPaper(laptop, zip, 'NEW');
    const byBody = (records: DataSourceRecord[]) =>
      [...records]
        .sort((first, second) =>
          String(first.body).localeCompare(String(second.body)),
        )
        .map(({ body, anchorRecordId, parentCommentId }) => [
          body,
          anchorRecordId,
          parentCommentId,
        ]);
    expect(byBody(await listComments(laptop.database, 'manuscript-1'))).toEqual(
      byBody(await listComments(home.database, 'manuscript-1')),
    );
  });

  it('ties them to the copy when the paper is added a second time', async () => {
    const home = openWorkspace();
    await writePaper(home.database, buildPaper());
    await commentOn(home);
    const zip = await exportPaper(home, 'manuscript-1', false, true);
    await importPaper(home, zip, 'NEW');
    const copy = (await home.database.table('manuscript').toArray()).find(
      ({ id }) => id !== 'manuscript-1',
    );
    const comments = await listComments(home.database, copy.id);
    expect(comments).toHaveLength(2);
    const root = comments.find(({ parentCommentId }) => !parentCommentId);
    const sections = await partsOf(home, 'manuscriptSection', copy.id);
    expect(sections.map(({ id }) => id)).toContain(root?.anchorRecordId);
    expect(root?.anchorRecordId).not.toBe('section-1');
    expect(
      comments.find(({ parentCommentId }) => parentCommentId)?.parentCommentId,
    ).toBe(root?.id);
  });
});
