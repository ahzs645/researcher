import {
  exportBytes,
  importBytes,
  openTestWorkspace,
  type TestWorkspace,
} from '@/local-db/research/workspace-archive/__tests__/workspaceTestEnvironment';

import {
  builtInStyles,
  type ChartStyle,
  loadStyles,
  safePalettes,
  type StyleStore,
} from '@ahzs645/graph-kit/chart-style';

import { createChartStyleStore } from '@/local-db/research/manuscript/chartStyleStore';

const [BLUE, RED] = safePalettes[0].colors;

const style = (name: string): ChartStyle => ({
  ...builtInStyles[0].style,
  name,
});

const open: TestWorkspace[] = [];
let sequence = 0;
const openStore = (): { workspace: TestWorkspace; store: StyleStore } => {
  sequence += 1;
  const workspace = openTestWorkspace(`chart-style-${sequence}`);
  open.push(workspace);
  return { workspace, store: createChartStyleStore(workspace.database) };
};
afterEach(() => {
  open.splice(0).forEach((workspace) => workspace.close());
});

const namesOf = async (store: StyleStore) =>
  (await loadStyles(store)).styles.map(({ style: { name } }) => name);

describe('chart styles of a workspace', () => {
  it('are saved, renamed and deleted, in the order of their names', async () => {
    const { store } = openStore();
    const talk = await store.save(style('Talk'));
    await store.save(style('Article'));
    expect(await namesOf(store)).toEqual(['Article', 'Talk']);

    expect(await store.save(style('A talk'), talk)).toBe(talk);
    expect(await namesOf(store)).toEqual(['A talk', 'Article']);

    await store.remove(talk);
    expect(await namesOf(store)).toEqual(['Article']);
  });

  it('keep colours by name apart from the styles', async () => {
    const { store } = openStore();
    expect(await store.names()).toBeNull();
    await store.saveNames([{ name: 'Site A', color: BLUE }]);
    await store.saveNames([{ name: 'Site B', color: RED }]);
    expect(await store.names()).toEqual([{ name: 'Site B', color: RED }]);
    expect(await store.list()).toEqual([]);
  });

  it('are shown beside a damaged one, which is named', async () => {
    const { workspace, store } = openStore();
    await store.save(style('Article'));
    await workspace.database
      .table('chartStyle')
      .put({ id: 'broken', kind: 'STYLE', name: 'Broken', content: '{' });
    const { styles, damaged } = await loadStyles(store);
    expect(styles).toHaveLength(1);
    expect(damaged.map(({ id }) => id)).toEqual(['broken']);
  });

  it('tell every open chart when they change', async () => {
    const { store } = openStore();
    const changed = jest.fn();
    const stop = store.watch?.(changed);
    await store.save(style('Article'));
    expect(changed).toHaveBeenCalledTimes(1);
    stop?.();
    await store.save(style('Talk'));
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('travel in a workspace file, changes and deletions too', async () => {
    const home = openStore();
    const office = openStore();
    const article = await home.store.save(style('Article'));
    const talk = await home.store.save(style('Talk'));
    await home.store.saveNames([{ name: 'Site A', color: BLUE }]);
    await importBytes(office.workspace, await exportBytes(home.workspace));
    expect(await loadStyles(office.store)).toEqual(
      await loadStyles(home.store),
    );

    await office.store.save(style('Paper'), article);
    await office.store.remove(talk);
    await importBytes(home.workspace, await exportBytes(office.workspace));
    expect(await namesOf(home.store)).toEqual(['Paper']);
    expect(await home.store.names()).toEqual([{ name: 'Site A', color: BLUE }]);
  });
});
