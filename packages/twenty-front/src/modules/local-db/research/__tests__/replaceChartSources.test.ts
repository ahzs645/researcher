import {
  openTestWorkspace,
  type TestWorkspace,
} from '@/local-db/research/workspace-archive/__tests__/workspaceTestEnvironment';

import {
  ChartChangedError,
  replaceChartSources,
} from '@/local-db/research/replaceChartSources';

describe('replaceChartSources', () => {
  let workspace: TestWorkspace;
  beforeEach(async () => {
    workspace = openTestWorkspace(`chart-sources-${Math.random()}`);
    await workspace.database.table('figure').bulkPut(
      ['a', 'b', 'c'].map((id) => ({
        id,
        caption: `Chart ${id}`,
        diagramSource: `old ${id}`,
        updatedAt: '2026-01-01T00:00:00.000Z',
        deletedAt: null,
      })),
    );
  });
  afterEach(() => workspace.close());

  const sources = async () =>
    (await workspace.database.table('figure').orderBy('id').toArray()).map(
      ({ diagramSource }) => diagramSource,
    );
  const change = (id: string) => ({
    id,
    before: `old ${id}`,
    after: `new ${id}`,
  });

  it('changes the charts, and brings them back when turned around', async () => {
    const changes = [change('a'), change('b')];
    expect(await replaceChartSources(workspace.database, changes)).toEqual([
      'a',
      'b',
    ]);
    expect(await sources()).toEqual(['new a', 'new b', 'old c']);
    expect(await workspace.database.table('figure').get('a')).toMatchObject({
      caption: 'Chart a',
      updatedAt: expect.not.stringMatching('2026-01-01T00:00:00.000Z'),
    });

    await replaceChartSources(
      workspace.database,
      changes.map(({ id, before, after }) => ({
        id,
        before: after,
        after: before,
      })),
    );
    expect(await sources()).toEqual(['old a', 'old b', 'old c']);
  });

  it('leaves charts alone that already look so', async () => {
    expect(
      await replaceChartSources(workspace.database, [
        { id: 'a', before: 'old a', after: 'old a' },
      ]),
    ).toEqual([]);
    expect(await workspace.database.table('figure').get('a')).toMatchObject({
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it.each([
    ['changed', { diagramSource: 'edited' }],
    ['deleted', { deletedAt: '2026-01-02T00:00:00.000Z' }],
  ])(
    'changes no chart when one was %s in the meantime',
    async (_what, edit) => {
      await workspace.database.table('figure').update('b', edit);
      const before = await sources();
      await expect(
        replaceChartSources(workspace.database, [change('a'), change('b')]),
      ).rejects.toThrow(ChartChangedError);
      expect(await sources()).toEqual(before);
    },
  );
});
