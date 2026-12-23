import 'fake-indexeddb/auto';

import Dexie from 'dexie';

import { getBridgeDatabaseNames } from '@/local-db/data-source/bridgeDatabaseNames';
import {
  getBridgeBackupDatabaseName,
  getBridgeHistoryDatabaseName,
  isBridgeResetPath,
  RESET_CONFIRMATION_STORAGE_KEY,
  resetBridgeWorkspace,
  takeAutomatedResetConfirmation,
} from '@/local-db/twenty-local/resetBridgeWorkspace';
import { getTwentyRawPathPrefix } from '@/local-db/twenty-local/getTwentyPublicBasePath';

jest.mock('@/local-db/twenty-local/getTwentyPublicBasePath', () => ({
  getTwentyRawPathPrefix: jest.fn(() => ''),
}));

const mockedGetTwentyRawPathPrefix = jest.mocked(getTwentyRawPathPrefix);

const setUrl = (url: string) => window.history.pushState({}, '', url);

describe('isBridgeResetPath', () => {
  beforeEach(() => {
    mockedGetTwentyRawPathPrefix.mockReturnValue('');
    setUrl('/');
  });

  it('is false for a normal path', () => {
    expect(isBridgeResetPath()).toBe(false);
  });

  it('matches /reset and nested paths', () => {
    setUrl('/reset');
    expect(isBridgeResetPath()).toBe(true);
    setUrl('/reset/anything');
    expect(isBridgeResetPath()).toBe(true);
  });

  it('matches /reset under a deploy sub-path', () => {
    mockedGetTwentyRawPathPrefix.mockReturnValue('/researcher');
    setUrl('/researcher/reset');
    expect(isBridgeResetPath()).toBe(true);
  });
});

describe('takeAutomatedResetConfirmation', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('cannot be given by an address', () => {
    setUrl(`/reset?${RESET_CONFIRMATION_STORAGE_KEY}=erase&confirm=1#erase`);
    expect(takeAutomatedResetConfirmation()).toBe(false);
  });

  it('is good for one reset', () => {
    window.sessionStorage.setItem(RESET_CONFIRMATION_STORAGE_KEY, 'erase');
    expect(takeAutomatedResetConfirmation()).toBe(true);
    expect(takeAutomatedResetConfirmation()).toBe(false);
  });
});

describe('resetBridgeWorkspace', () => {
  const databasesOf = (mode: 'blank' | 'demo') => [
    ...Object.values(getBridgeDatabaseNames(mode)),
    getBridgeHistoryDatabaseName(mode),
    getBridgeBackupDatabaseName(mode),
  ];

  beforeEach(async () => {
    window.sessionStorage.clear();
    for (const name of [...databasesOf('blank'), ...databasesOf('demo')]) {
      const database = new Dexie(name);
      database.version(1).stores({ manuscript: 'id' });
      await database.open();
      database.close();
    }
  });

  it.each([
    ['blank', 'demo'],
    ['demo', 'blank'],
  ] as const)(
    'erases the %s records, settings and save points, and leaves %s alone',
    async (erased, kept) => {
      window.sessionStorage.setItem('researcher-workspace-choice', 'demo');

      await resetBridgeWorkspace(erased);

      expect((await Dexie.getDatabaseNames()).sort()).toEqual(
        databasesOf(kept).sort(),
      );
      expect(
        window.sessionStorage.getItem('researcher-workspace-choice'),
      ).toBeNull();
    },
  );
});
