import {
  buildPaper,
  exportBytes,
  importBytes,
  openTestWorkspace,
  PNG_DATA_URL,
  type TestWorkspace,
  writePaper,
} from './workspaceTestEnvironment';

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import { comparePapers } from '@/local-db/research/history/researchHistoryCompare';
import { readPaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import { createSavePoint } from '@/local-db/research/history/researchHistorySavePoints';
import { readImportedDocumentFile } from '@/local-db/research/manuscript/manuscriptDocxFile';
import { writeGraphKitSource } from '@/local-db/research/manuscript/manuscriptGraphKit';
import { prepareManuscriptImport } from '@/local-db/research/manuscript/manuscriptImportPrepare';
import { addPortableResearchPaperFiles } from '@/local-db/research/manuscript/manuscriptPortableZip';
import {
  describePaper,
  preparePaperZipExport,
} from '@/local-db/research/workspace-archive/paperZipExport';
import { matchPaperZip } from '@/local-db/research/workspace-archive/paperZipHistory';
import { buildIncomingPaper } from '@/local-db/research/workspace-archive/paperZipIncoming';
import { readPaperZip } from '@/local-db/research/workspace-archive/paperZipRead';
import {
  applyWorkspaceImport,
  reviewWorkspaceImport,
} from '@/local-db/research/workspace-archive/workspaceImport';
import { byteSourceFromBytes } from '@/local-db/research/workspace-archive/workspaceZipReader';

const MANUSCRIPT_ID = 'manuscript-1';

const chartSource = (slope: number): string =>
  writeGraphKitSource({
    kind: 'xy',
    version: 1,
    series: [
      {
        name: 'Pairs',
        points: [
          [1, slope],
          [2, 2 * slope],
        ],
      },
    ],
    options: { view: 'scatter', legend: 'none', width: 900, height: 480 },
  });
const NEWER_CHART = '{"kind":"xy","version":99,"series":[]}';

const chartRecord = {
  id: 'chart',
  manuscriptId: MANUSCRIPT_ID,
  name: 'Fit',
  refKey: 'chart',
  caption: 'A fit.',
  assetKind: 'FIGURE',
  imageSource: 'DIAGRAM',
  imageUrl: PNG_DATA_URL,
  diagramSource: chartSource(1),
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
};

const open: TestWorkspace[] = [];
const openWorkspace = (): TestWorkspace => {
  const workspace = openTestWorkspace(`chart-preview-${open.length}`);
  open.push(workspace);
  return workspace;
};
const openWithChart = async (changes: object = {}): Promise<TestWorkspace> => {
  const workspace = openWorkspace();
  await writePaper(workspace.database, buildPaper());
  await workspace.database.table('figure').put({ ...chartRecord, ...changes });
  return workspace;
};
afterAll(() => open.forEach((workspace) => workspace.close()));

type Entry = Record<string, unknown>;

const rezip = (
  bytes: Uint8Array,
  change: (manifest: { figures: Entry[] } & Entry) => void,
): Uint8Array => {
  const files = unzipSync(bytes);
  const manifest = JSON.parse(strFromU8(files['research-paper.json']));
  change(manifest);
  files['research-paper.json'] = Uint8Array.from(
    strToU8(JSON.stringify(manifest)),
  );
  return zipSync(files);
};

const changeChart = (bytes: Uint8Array, changes: Entry): Uint8Array =>
  rezip(bytes, ({ figures }) => {
    const chart = figures.find(({ refKey }) => refKey === 'chart');
    Object.assign(chart ?? {}, changes);
  });

// What Researcher itself writes for a paper that still holds previews.
const exportZip = async ({
  database,
  history,
}: TestWorkspace): Promise<Uint8Array> => {
  const { source } = await preparePaperZipExport({
    database,
    history,
    manuscriptId: MANUSCRIPT_ID,
  });
  if (source.records === undefined) throw new Error('No records');
  const files: Record<string, Uint8Array> = {};
  addPortableResearchPaperFiles(
    files,
    source,
    {},
    describePaper(source.records).submissionMaterials,
  );
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, bytes]) => [
        path,
        Uint8Array.from(bytes),
      ]),
    ),
  );
};

// A build script's ZIP: no ids, a chart with its data and a preview.
const buildScriptZip = async (changes: object = {}): Promise<Uint8Array> =>
  rezip(await exportZip(await openWithChart(changes)), (manifest) => {
    delete manifest.identity;
    delete manifest.linkedRecords;
    manifest.exportStyle = {};
    manifest.submissionMaterials = {};
  });

const importZip = async (
  workspace: TestWorkspace,
  bytes: Uint8Array,
  kind: 'NEW' | 'UPDATE',
  manuscriptId = MANUSCRIPT_ID,
) => {
  const { database, history } = workspace;
  const zip = await readPaperZip(byteSourceFromBytes(bytes));
  const incoming = await buildIncomingPaper({
    zip,
    target:
      kind === 'NEW'
        ? { kind }
        : {
            kind,
            manuscriptId,
            matches: (
              await matchPaperZip({ zip, manuscriptId, database, history })
            ).matches,
          },
    sourceName: 'paper.zip',
    database,
    history,
  });
  const review = await reviewWorkspaceImport(workspace, incoming);
  const result = await applyWorkspaceImport({
    stores: workspace,
    review,
    choices: new Map(
      review.plan.entries
        .filter(({ decision }) => decision === 'ASK')
        .map(({ key }) => [key, 'THEIRS' as const]),
    ),
    sourceName: 'paper.zip',
  });
  return { zip, result, manuscriptId: result.manuscriptId ?? manuscriptId };
};

const chartIn = async ({ database }: TestWorkspace) =>
  (await database.table('figure').toArray()).find(
    ({ refKey, deletedAt }) => refKey === 'chart' && !deletedAt,
  );

const NOTHING = { added: 0, updated: 0, deleted: 0, copied: 0 };

describe('importing a ZIP whose charts come with a preview picture', () => {
  it('should keep the data, drop the preview, and find the same ZIP unchanged', async () => {
    const bytes = await buildScriptZip();
    const workspace = openWorkspace();
    const first = await importZip(workspace, bytes, 'NEW');
    expect(first.zip.keptPictures).toEqual([]);
    const chart = await chartIn(workspace);
    expect(chart).toMatchObject({
      imageSource: 'DIAGRAM',
      diagramSource: chartSource(1),
    });
    expect(chart?.imageUrl ?? '').toBe('');
    const second = await importZip(
      workspace,
      bytes,
      'UPDATE',
      first.manuscriptId,
    );
    expect(second.result).toMatchObject(NOTHING);
  });

  it('should keep the picture of a chart that cannot be drawn, and say so', async () => {
    const bytes = await buildScriptZip({ diagramSource: NEWER_CHART });
    const workspace = openWorkspace();
    const { zip, manuscriptId } = await importZip(workspace, bytes, 'NEW');
    expect(zip.keptPictures).toEqual([
      { figureName: 'Fit', reason: expect.any(String) },
    ]);
    expect(await chartIn(workspace)).toMatchObject({
      imageUrl: PNG_DATA_URL,
      diagramSource: NEWER_CHART,
    });
    expect(
      (await importZip(workspace, bytes, 'UPDATE', manuscriptId)).result,
    ).toMatchObject(NOTHING);
  });

  it('should keep a picture that was uploaded over a chart', async () => {
    const workspace = openWorkspace();
    await importZip(
      workspace,
      await buildScriptZip({ imageSource: 'UPLOAD' }),
      'NEW',
    );
    expect(await chartIn(workspace)).toMatchObject({
      imageSource: 'UPLOAD',
      imageUrl: PNG_DATA_URL,
    });
  });

  it('should do the same when the parts go into an open paper', async () => {
    const read = async (changes: object) => {
      const bytes = await buildScriptZip(changes);
      const document = await readImportedDocumentFile({
        name: 'paper.zip',
        arrayBuffer: async () => Uint8Array.from(bytes).buffer,
      } as File);
      const chart = prepareManuscriptImport(document, true).figures.find(
        ({ refKey }) => refKey === 'chart',
      );
      return { chart, warnings: document.warnings };
    };
    expect(await read({})).toEqual({
      chart: expect.objectContaining({
        imageUrl: '',
        diagramSource: chartSource(1),
      }),
      warnings: undefined,
    });
    expect(await read({ diagramSource: NEWER_CHART })).toEqual({
      chart: expect.objectContaining({ imageUrl: PNG_DATA_URL }),
      warnings: [expect.stringContaining('“Fit” is a chart this version')],
    });
    expect((await read({ imageSource: 'UPLOAD' })).chart?.imageUrl).toBe(
      PNG_DATA_URL,
    );
  });
});

describe('a paper that was imported with its previews', () => {
  it('should find its own ZIP and the build script’s ZIP unchanged', async () => {
    const workspace = await openWithChart();
    const own = await exportZip(workspace);
    expect((await importZip(workspace, own, 'UPDATE')).result).toMatchObject(
      NOTHING,
    );
    // The same paper from a workspace that has already left the preview out.
    expect(
      (
        await importZip(
          workspace,
          changeChart(own, { imagePath: undefined }),
          'UPDATE',
        )
      ).result,
    ).toMatchObject(NOTHING);
    expect((await chartIn(workspace))?.imageUrl).toBe(PNG_DATA_URL);
  });

  it('should not keep the preview of a chart that changed', async () => {
    const workspace = await openWithChart();
    const changed = changeChart(await exportZip(workspace), {
      diagramSource: chartSource(5),
    });
    expect(
      (await importZip(workspace, changed, 'UPDATE')).result,
    ).toMatchObject({ ...NOTHING, updated: 1 });
    expect(await chartIn(workspace)).toMatchObject({
      imageUrl: '',
      diagramSource: chartSource(5),
    });
  });

  it('should take a picture that was uploaded over the chart elsewhere', async () => {
    const workspace = await openWithChart();
    const changed = changeChart(await exportZip(workspace), {
      imageSource: 'UPLOAD',
    });
    await importZip(workspace, changed, 'UPDATE');
    expect(await chartIn(workspace)).toMatchObject({
      imageSource: 'UPLOAD',
      imageUrl: PNG_DATA_URL,
    });
  });

  it('should draw the chart again where a picture had replaced it', async () => {
    const workspace = await openWithChart({ imageSource: 'UPLOAD' });
    const changed = changeChart(await exportZip(workspace), {
      imageSource: 'DIAGRAM',
    });
    await importZip(workspace, changed, 'UPDATE');
    const chart = await chartIn(workspace);
    expect(chart?.imageSource).toBe('DIAGRAM');
    expect(chart?.imageUrl ?? '').toBe('');
  });

  it('should travel in a workspace backup without a change', async () => {
    const source = await openWithChart();
    await createSavePoint({
      store: source.history,
      manuscriptId: MANUSCRIPT_ID,
      paperRecords: await readPaperRecords(source.database, MANUSCRIPT_ID),
      kind: 'MANUAL',
      message: 'Before',
    });
    const backup = await exportBytes(source);
    const target = openWorkspace();
    await importBytes(target, backup);
    const review = await importBytes(target, backup);
    expect(JSON.stringify(review)).not.toContain('"UPDATE"');
    expect((await chartIn(target))?.imageUrl).toBe(PNG_DATA_URL);
  });

  it('should not show a preview that went away as a change in the history', async () => {
    const workspace = await openWithChart();
    const before = await readPaperRecords(workspace.database, MANUSCRIPT_ID);
    const change = async (changes: object) => {
      await workspace.database.table('figure').update('chart', changes);
      return comparePapers(
        before,
        await readPaperRecords(workspace.database, MANUSCRIPT_ID),
      );
    };
    expect(JSON.stringify(await change({ imageUrl: '' }))).not.toContain(
      'CHANGED',
    );
    const edited = JSON.stringify(
      await change({ imageUrl: '', diagramSource: chartSource(2) }),
    );
    expect(edited).toContain('"field":"diagramSource"');
    expect(edited).not.toContain('"field":"imageUrl"');
    expect(
      JSON.stringify(
        await change({
          imageSource: 'UPLOAD',
          imageUrl: 'data:image/png;base64,AAAA',
          diagramSource: chartSource(1),
        }),
      ),
    ).toContain('"field":"imageUrl"');
  });
});
