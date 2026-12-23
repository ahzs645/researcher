import {
  buildEveryField,
  buildPaper,
  editRecord,
  exportBytes,
  importBytes,
  openTestWorkspace,
  readAllRecords,
  type TestWorkspace,
  writePaper,
} from './workspaceTestEnvironment';

import { unzipSync } from 'fflate';

import { getBridgeDataSourceBundle } from '@/local-db/data-source/buildBridgeDataSource';
import { readPaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  createSavePoint,
  loadSavePointRecords,
} from '@/local-db/research/history/researchHistorySavePoints';
import {
  LEFT_OUT_OBJECTS,
  WORKSPACE_ARCHIVE_OBJECTS,
} from '@/local-db/research/workspace-archive/workspaceArchiveObjects';

const open: TestWorkspace[] = [];
let sequence = 0;
const openWorkspace = (): TestWorkspace => {
  sequence += 1;
  const workspace = openTestWorkspace(`round-trip-${sequence}`);
  open.push(workspace);
  return workspace;
};
afterEach(() => {
  open.splice(0).forEach((workspace) => workspace.close());
});

const savePaper = async (
  workspace: TestWorkspace,
  message: string,
  manuscriptId = 'manuscript-1',
) =>
  (
    await createSavePoint({
      store: workspace.history,
      manuscriptId,
      paperRecords: await readPaperRecords(workspace.database, manuscriptId),
      kind: 'MANUAL',
      message,
    })
  ).savePoint;

describe('workspace archive', () => {
  it('has a decision for every object in the workspace', () => {
    expect(
      [...WORKSPACE_ARCHIVE_OBJECTS, ...Object.keys(LEFT_OUT_OBJECTS)].sort(),
    ).toEqual(
      getBridgeDataSourceBundle()
        .objects.map(({ nameSingular }) => nameSingular)
        .sort(),
    );
  });

  it('restores every field of every object, deleted records included', async () => {
    const source = openWorkspace();
    const target = openWorkspace();
    await writePaper(source.database, buildEveryField());
    const before = await readAllRecords(source.database);
    expect(before.figure).toHaveLength(2);

    await importBytes(target, await exportBytes(source));

    expect(await readAllRecords(target.database)).toEqual(before);
  });

  it('restores the whole history, with images that are no longer used', async () => {
    const source = openWorkspace();
    const target = openWorkspace();
    await writePaper(source.database, buildPaper());
    const first = await savePaper(source, 'First');
    await editRecord(source, 'figure', 'figure-1', {
      imageUrl: 'data:image/png;base64,iVBORw0KGgoAAAA=',
    });
    await editRecord(source, 'manuscriptSection', 'section-1', {
      content: 'Dust travels very far.',
    });
    await savePaper(source, 'Second');

    await importBytes(target, await exportBytes(source));

    const points = await source.history.listSavePoints('manuscript-1');
    expect(points).toHaveLength(2);
    expect(await target.history.listSavePoints('manuscript-1')).toEqual(points);
    expect(await target.history.getHead('manuscript-1')).toBe(points[0].id);
    expect(await loadSavePointRecords(target.history, first)).toEqual(
      await loadSavePointRecords(source.history, first),
    );
  });

  it('gives identical files for an unchanged workspace, here and after a restore', async () => {
    const source = openWorkspace();
    const target = openWorkspace();
    await writePaper(source.database, buildEveryField());
    await writePaper(source.database, buildPaper());
    const first = await exportBytes(source);
    const second = await exportBytes(source);
    expect(Buffer.from(second).equals(Buffer.from(first))).toBe(true);

    await importBytes(target, first);
    const third = await exportBytes(target);
    expect(Object.keys(unzipSync(third))).toEqual(
      Object.keys(unzipSync(first)),
    );
    expect(Buffer.from(third).equals(Buffer.from(first))).toBe(true);
  });

  it('lays a paper out as files that read well in Git', async () => {
    const source = openWorkspace();
    await writePaper(source.database, buildPaper());
    await editRecord(source, 'figure', 'figure-1', {
      refKey: 'fig-map',
      diagramSource: '{"b":1,"a":2}',
      tableData: 'a | b\n1 | 2',
    });
    const before = unzipSync(await exportBytes(source));
    const paths = Object.keys(before).filter((path) =>
      path.startsWith('papers/'),
    );
    expect(paths).toMatchInlineSnapshot(`
[
  "papers/aerosol-optics-manuscri/paper.json",
  "papers/aerosol-optics-manuscri/sections/introduction-section1.md",
  "papers/aerosol-optics-manuscri/sections/methods-section2.md",
  "papers/aerosol-optics-manuscri/sections.json",
  "papers/aerosol-optics-manuscri/figures/fig-map-figure1.chart.json",
  "papers/aerosol-optics-manuscri/figures/fig-map-figure1.png",
  "papers/aerosol-optics-manuscri/figures/fig-map-figure1.table.md",
  "papers/aerosol-optics-manuscri/figures.json",
  "papers/aerosol-optics-manuscri/references.json",
  "papers/aerosol-optics-manuscri/record-details.json",
]
`);
    await editRecord(source, 'manuscriptSection', 'section-2', {
      content: 'We measured it twice.',
    });
    const after = unzipSync(await exportBytes(source));
    const changed = Object.keys(after).filter(
      (path) =>
        !path.startsWith('history/') &&
        (before[path] === undefined ||
          !Buffer.from(before[path]).equals(Buffer.from(after[path]))),
    );
    expect(changed).toMatchInlineSnapshot(`
[
  "papers/aerosol-optics-manuscri/sections/methods-section2.md",
  "papers/aerosol-optics-manuscri/record-details.json",
  "researcher-workspace.json",
]
`);
  });

  it('leaves out sign-in data and server objects', async () => {
    const source = openWorkspace();
    await writePaper(source.database, buildPaper());
    await source.database
      .table('connectedAccount')
      .put({ id: 'account-1', accessToken: 'SECRET-TOKEN' });
    const text = Object.values(unzipSync(await exportBytes(source)))
      .map((bytes) => Buffer.from(bytes).toString())
      .join('\n');
    expect(text).not.toContain('SECRET-TOKEN');
  });
});
