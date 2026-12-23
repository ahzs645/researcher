import 'fake-indexeddb/auto';

import Dexie from 'dexie';

import {
  closeBridgeDataSourceForReset,
  ensureBridgeDataSourceSeeded,
  getBridgeDataSource,
} from '@/local-db/data-source/buildBridgeDataSource';

const setUrl = (url: string) => window.history.pushState({}, '', url);

// A page load: nothing in memory, the browser tab's storage kept.
const openPage = async (url: string) => {
  closeBridgeDataSourceForReset();
  setUrl(url);
  await ensureBridgeDataSourceSeeded();
  return getBridgeDataSource();
};

const namesOf = async (objectName: string) =>
  (await getBridgeDataSource().findMany(objectName, { first: 200 }, {})).records
    .map(({ name }) => name)
    .sort();

const readEverything = async () => {
  const tables = getBridgeDataSource().db.tables;
  return Object.fromEntries(
    await Promise.all(
      tables.map(async (table) => [table.name, await table.toArray()] as const),
    ),
  );
};

describe('the demo and the workspace', () => {
  beforeEach(async () => {
    closeBridgeDataSourceForReset();
    for (const name of await Dexie.getDatabaseNames()) {
      await Dexie.delete(name);
    }
    window.sessionStorage.clear();
  });

  it.each(['/demo', '/?demo=1', '/demo/anything'])(
    'opening %s leaves a written paper untouched',
    async (demoUrl) => {
      const workspace = await openPage('/');
      await workspace.createOne('manuscript', { name: 'My paper' }, {});
      await workspace.createOne(
        'manuscriptSection',
        { name: 'Introduction', content: 'Months of work' },
        {},
      );
      const before = await readEverything();

      await openPage(demoUrl);
      expect(await namesOf('manuscript')).not.toContain('My paper');
      expect((await namesOf('manuscript')).length).toBeGreaterThan(0);

      window.sessionStorage.clear();
      await openPage('/');
      expect(await readEverything()).toEqual(before);
    },
  );

  it('keeps what is written in the demo when the demo is opened again', async () => {
    const demo = await openPage('/demo');
    for (const company of (await demo.findMany('company', {}, {})).records) {
      await demo.deleteOne('company', company.id, {});
    }
    await demo.createOne('manuscript', { name: 'Tried in the demo' }, {});

    await openPage('/demo');
    expect(await namesOf('manuscript')).toContain('Tried in the demo');
    expect(await namesOf('company')).toEqual([]);
  });

  it('goes back to the workspace from the bare address', async () => {
    await (
      await openPage('/')
    ).createOne('manuscript', { name: 'My paper' }, {});
    await openPage('/demo');
    // Reloading a page inside the demo stays in the demo.
    await openPage('/objects/manuscripts');
    expect(await namesOf('manuscript')).not.toContain('My paper');

    await openPage('/');
    expect(await namesOf('manuscript')).toEqual(['My paper']);
  });

  it('keeps showing samples that an earlier version put in the workspace', async () => {
    // Before the demo had a database of its own, its records and the edits
    // made to them were in the workspace, and the tab remembered the choice.
    const workspace = await openPage('/');
    await workspace.createOne('company', { name: 'Sample institution' }, {});
    await workspace.createOne('manuscript', { name: 'Edited sample' }, {});
    const before = await readEverything();
    window.sessionStorage.setItem('research-seed-mode', 'demo');

    await openPage('/objects/manuscripts');
    expect(await readEverything()).toEqual(before);

    await openPage('/demo');
    expect(await namesOf('manuscript')).not.toContain('Edited sample');
    await openPage('/');
    expect(await readEverything()).toEqual(before);
  });
});
