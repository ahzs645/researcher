import {
  buildPaper,
  exportBytes,
  importBytes,
  openTestWorkspace,
  readAllRecords,
  type TestWorkspace,
  writePaper,
} from './workspaceTestEnvironment';

import { readPaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import { restoreSavePoint } from '@/local-db/research/history/researchHistoryRestore';
import { createSavePoint } from '@/local-db/research/history/researchHistorySavePoints';
import {
  combineGraphKitFigures,
  drawGraphKitFigure,
  readGraphKitSource,
  writeGraphKitSource,
} from '@/local-db/research/manuscript/manuscriptGraphKit';
import { replaceCombinedFigures } from '@/local-db/research/replaceCombinedFigures';

const MANUSCRIPT_ID = 'manuscript-1';
const TIMES = {
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
};

const chartFigure = (id: string, slope: number) => ({
  ...TIMES,
  id,
  manuscriptId: MANUSCRIPT_ID,
  refKey: id,
  caption: `Chart ${id}.`,
  assetKind: 'FIGURE',
  imageSource: 'DIAGRAM',
  imageUrl: '',
  diagramSource: writeGraphKitSource({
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
    publication: { preset: 'journal' },
  }),
});

const open: TestWorkspace[] = [];
const openWorkspace = (name: string): TestWorkspace => {
  const workspace = openTestWorkspace(name);
  open.push(workspace);
  return workspace;
};
afterEach(() => {
  open.splice(0).forEach((workspace) => workspace.close());
});

const savePaper = async (workspace: TestWorkspace, message: string) =>
  (
    await createSavePoint({
      store: workspace.history,
      manuscriptId: MANUSCRIPT_ID,
      paperRecords: await readPaperRecords(workspace.database, MANUSCRIPT_ID),
      kind: 'MANUAL',
      message,
    })
  ).savePoint;

const readPaper = async ({ database }: TestWorkspace) => {
  const { figure, manuscriptSection } = await readAllRecords(database);
  return {
    charts: figure
      .filter(({ id, deletedAt }) => /^(one|two|both)$/.test(id) && !deletedAt)
      .map(({ id }) => id),
    grid: figure.find(({ id }) => id === 'both')?.diagramSource,
    text: manuscriptSection.find(({ id }) => id === 'section-1')?.content,
  };
};

const SEPARATE_TEXT = 'See [#one] and [#two].\n\n[[asset:one]]';
const COMBINED_TEXT = 'See [#both]a and [#both]b.\n\n[[asset:both]]';

describe('a figure combined from charts', () => {
  it('should survive a save point, a restore, an export and an import', async () => {
    const source = openWorkspace('combined-source');
    const parts = [chartFigure('one', 1), chartFigure('two', 3)];
    await writePaper(source.database, buildPaper());
    await source.database.table('figure').bulkPut(parts);
    await source.database
      .table('manuscriptSection')
      .update('section-1', { content: SEPARATE_TEXT });
    const separate = await savePaper(source, 'Separate');

    const grid = writeGraphKitSource(
      combineGraphKitFigures(
        parts.map(({ diagramSource }) => readGraphKitSource(diagramSource)),
        2,
        { citationStyleId: 'copernicus-publications' },
      ),
    );
    await source.database.table('figure').put({
      ...parts[0],
      id: 'both',
      refKey: 'both',
      caption: '(a) One. (b) Two.',
      diagramSource: grid,
    });
    await replaceCombinedFigures({
      database: source.database,
      manuscriptId: MANUSCRIPT_ID,
      combinedKey: 'both',
      combinedId: 'both',
      parts: parts.map((figure) => ({ figure, panelCount: 1 })),
    });
    const combined = await savePaper(source, 'Combined');
    const combinedPaper = { charts: ['both'], grid, text: COMBINED_TEXT };
    expect(await readPaper(source)).toEqual(combinedPaper);

    const restore = (savePoint: typeof combined) =>
      restoreSavePoint({
        database: source.database,
        store: source.history,
        savePoint,
        scope: { kind: 'PAPER' },
        beforeMessage: 'Before',
        afterMessage: 'After',
      });
    await restore(separate);
    expect(await readPaper(source)).toMatchObject({
      charts: ['one', 'two'],
      text: SEPARATE_TEXT,
    });
    await restore(combined);
    expect(await readPaper(source)).toEqual(combinedPaper);

    const target = openWorkspace('combined-target');
    await importBytes(target, await exportBytes(source));
    expect(await readPaper(target)).toEqual(combinedPaper);
    const imported = (await readPaper(target)).grid as string;
    expect(drawGraphKitFigure(readGraphKitSource(imported), null)).toContain(
      '>(b)<',
    );
    // The history comes along, so the paper can be taken apart there as well.
    expect(await target.history.listSavePoints(MANUSCRIPT_ID)).toEqual(
      await source.history.listSavePoints(MANUSCRIPT_ID),
    );
  });
});
