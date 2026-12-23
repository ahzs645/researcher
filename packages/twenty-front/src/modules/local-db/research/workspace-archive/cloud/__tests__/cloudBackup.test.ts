import { setUpFakeGoogle } from './fakeGoogleBrowser';

import {
  buildEveryField,
  buildPaper,
  createClock,
  editRecord,
  openTestWorkspace,
  readAllRecords,
  type TestWorkspace,
  writePaper,
} from '@/local-db/research/workspace-archive/__tests__/workspaceTestEnvironment';

import {
  type CloudBackup,
  createCloudBackup,
} from '@/local-db/research/workspace-archive/cloud/cloudBackup';
import { type CloudBackupFile } from '@/local-db/research/workspace-archive/cloud/cloudBackupService';
import { createGoogleDriveBackupService } from '@/local-db/research/workspace-archive/cloud/google-drive/googleDriveBackupService';
import { createGoogleSession } from '@/local-db/research/workspace-archive/cloud/google-drive/googleIdentity';
import { rememberImportedBackup } from '@/local-db/research/workspace-archive/cloud/rememberImportedBackup';
import { readWorkspaceArchive } from '@/local-db/research/workspace-archive/workspaceArchiveRead';
import {
  importWorkspace,
  readBackupStatus,
} from '@/local-db/research/workspace-archive/workspaceBackup';
import { reviewWorkspaceImport } from '@/local-db/research/workspace-archive/workspaceImport';
import { type MergeChoice } from '@/local-db/research/workspace-archive/workspaceMergePlan';
import { byteSourceFromBlob } from '@/local-db/research/workspace-archive/workspaceZipReader';

const CLIENT_ID = '123-abc.apps.googleusercontent.com';
const MINUTE = 60_000;

type Google = ReturnType<typeof setUpFakeGoogle>;
type Browser = { workspace: TestWorkspace; cloud: CloudBackup };

let workspaceCount = 0;
const opened: TestWorkspace[] = [];

const openBrowser = async (
  google: Google,
  runAlone?: Parameters<typeof createCloudBackup>[0]['runAlone'],
): Promise<Browser> => {
  workspaceCount += 1;
  const workspace = openTestWorkspace(`cloud-test-${workspaceCount}`);
  opened.push(workspace);
  const cloud = createCloudBackup({
    service: createGoogleDriveBackupService({
      session: createGoogleSession(() => google.time.now),
      fetch: google.network.fetch,
      wait: async () => undefined,
    }),
    getStores: () => workspace,
    getWorkspaceMode: async () => 'SOLO',
    getClientId: () => CLIENT_ID,
    now: () => google.time.now,
    ...(runAlone === undefined ? {} : { runAlone }),
  });
  await cloud.load();
  return { workspace, cloud };
};

const importFromCloud = async (
  { workspace, cloud }: Browser,
  file: CloudBackupFile,
  choice?: MergeChoice,
) => {
  const review = await reviewWorkspaceImport(
    workspace,
    await readWorkspaceArchive(
      byteSourceFromBlob(await cloud.service.download(file)),
    ),
  );
  const choices = new Map<string, MergeChoice>(
    choice === undefined
      ? []
      : review.plan.entries
          .filter(({ decision }) => decision === 'ASK')
          .map(({ key }) => [key, choice]),
  );
  await importWorkspace({
    stores: workspace,
    review,
    choices,
    sourceName: file.name,
  });
  await rememberImportedBackup(workspace, file.id);
  return review;
};

const savedFiles = ({ drive }: Google) =>
  drive
    .visible()
    .filter(({ appProperties }) => appProperties.sha256 !== undefined);

const PAPER_ID = 'manuscript-1';
const editPaper = ({ workspace }: Browser, name: string) =>
  editRecord(workspace, 'manuscript', PAPER_ID, { name });

const setUp = async () => {
  const google = setUpFakeGoogle();
  const laptop = await openBrowser(google);
  await writePaper(laptop.workspace.database, buildPaper());
  return { google, laptop };
};

afterEach(() => {
  jest.restoreAllMocks();
  delete (window as unknown as { google?: unknown }).google;
  opened.splice(0).forEach((workspace) => workspace.close());
});

describe('saving to the cloud', () => {
  it('counts as the last backup once the file was checked, not before', async () => {
    const { google, laptop } = await setUp();
    const { cloud, workspace } = laptop;
    await cloud.connect();
    let statusWhileChecking: unknown = 'not read';
    google.drive.interferences.push((request) => {
      if (request.method !== 'PUT') return undefined;
      void readBackupStatus(workspace).then((status) => {
        statusWhileChecking = status.lastBackup;
      });
      return { status: 503 };
    });
    await cloud.save();
    expect(cloud.getSnapshot()).toMatchObject({ error: null, activity: null });
    expect(statusWhileChecking).toBeUndefined();
    expect(await readBackupStatus(workspace)).toMatchObject({
      lastBackup: { cloudName: 'Google Drive' },
      hasChanges: false,
    });
    expect(savedFiles(google)[0].name).toMatch(
      /^researcher-workspace-\d{4}-\d\d-\d\d-\d{4}\.zip$/,
    );
  });

  it('leaves the last backup alone when the file did not arrive whole', async () => {
    const { google, laptop } = await setUp();
    const { cloud, workspace } = laptop;
    await cloud.connect();
    google.drive.interferences.push((request) => {
      const [file] = savedFiles(google);
      if (file === undefined) return undefined;
      file.bytes = file.bytes.slice(1);
      return request.method === 'PUT' ? undefined : { status: 503 };
    });
    await cloud.save();
    expect(cloud.getSnapshot().error).toEqual({ code: 'NOT_WHOLE' });
    expect((await readBackupStatus(workspace)).lastBackup).toBeUndefined();
    expect((await workspace.backup.getCloudState()).lastSave).toBeUndefined();
  });

  it('never replaces an earlier backup', async () => {
    const { google, laptop } = await setUp();
    await laptop.cloud.connect();
    await laptop.cloud.save();
    const [first] = savedFiles(google);
    const before = Buffer.from(first.bytes);
    await editPaper(laptop, 'Second title');
    await laptop.cloud.save();
    expect(savedFiles(google)).toHaveLength(2);
    expect(Buffer.compare(first.bytes, before)).toBe(0);
  });

  it('brings every record back in another browser', async () => {
    const { google, laptop } = await setUp();
    for (const [objectName, records] of Object.entries(buildEveryField())) {
      await laptop.workspace.database.table(objectName).bulkPut(records);
    }
    await laptop.cloud.connect();
    await laptop.cloud.save();
    const desktop = await openBrowser(google);
    await desktop.cloud.connect();
    const [file] = desktop.cloud.getSnapshot().files ?? [];
    await importFromCloud(desktop, file);
    expect(await readAllRecords(desktop.workspace.database)).toEqual(
      await readAllRecords(laptop.workspace.database),
    );
    // It holds all there is here, so there is nothing to save.
    expect(await readBackupStatus(desktop.workspace)).toMatchObject({
      hasChanges: false,
    });
  });

  it('keeps no token among what it remembers', async () => {
    const { laptop } = await setUp();
    await laptop.cloud.connect();
    await laptop.cloud.save();
    const remembered = JSON.stringify([
      await laptop.workspace.backup.getCloudState(),
      await laptop.workspace.backup.getLastBackup(),
      laptop.cloud.getSnapshot(),
    ]);
    expect(remembered).not.toMatch(/ya29|upload_id/);
  });

  it('forgets the account when disconnected', async () => {
    const { laptop } = await setUp();
    const { cloud } = laptop;
    await cloud.connect();
    await cloud.setAutoSave({ isOn: true });
    expect(await cloud.disconnect()).toBe(true);
    expect(cloud.getSnapshot()).toMatchObject({
      isConnected: false,
      settings: { autoSave: { isOn: false } },
    });
    expect(cloud.getSnapshot().settings?.account).toBeUndefined();
  });

  it('says so when another tab is saving', async () => {
    const google = setUpFakeGoogle();
    const { cloud } = await openBrowser(google, async () => false);
    await cloud.connect();
    await cloud.save();
    expect(cloud.getSnapshot().error).toEqual({ code: 'ANOTHER_TAB' });
  });
});

describe('an upload that stops', () => {
  const loseConnection = ({ drive, network }: Google) =>
    drive.interferences.push(({ method }) => {
      if (method !== 'PUT') return undefined;
      network.setOnline(false);
      return 'LOST';
    });

  it('is carried on when the connection is back', async () => {
    const { google, laptop } = await setUp();
    const { cloud, workspace } = laptop;
    await cloud.connect();
    loseConnection(google);
    await cloud.save();
    expect(cloud.getSnapshot()).toMatchObject({
      error: { code: 'OFFLINE' },
      stoppedUpload: { percent: 0 },
    });
    expect((await readBackupStatus(workspace)).lastBackup).toBeUndefined();
    await cloud.checkAutoSave();
    expect(savedFiles(google)).toHaveLength(0);
    google.network.setOnline(true);
    await cloud.checkAutoSave();
    expect(savedFiles(google)).toHaveLength(1);
    expect(cloud.getSnapshot()).toMatchObject({
      error: null,
      stoppedUpload: null,
    });
    expect((await readBackupStatus(workspace)).hasChanges).toBe(false);
  });

  it('is finished after connecting again when the hour ran out', async () => {
    const { google, laptop } = await setUp();
    const { cloud } = laptop;
    await cloud.connect();
    google.drive.interferences.push(({ method }) => {
      if (method === 'PUT') google.time.now += 60 * MINUTE;
      return undefined;
    });
    await cloud.save();
    expect(cloud.getSnapshot()).toMatchObject({
      error: { code: 'SIGN_IN_NEEDED' },
      isConnected: false,
    });
    // It does not open a window by itself.
    await cloud.checkAutoSave();
    expect(google.identity.requested).toHaveLength(1);
    google.drive.interferences.length = 0;
    await cloud.connect();
    expect(cloud.getSnapshot()).toMatchObject({
      error: null,
      stoppedUpload: null,
    });
    expect(savedFiles(google)).toHaveLength(1);
    expect(cloud.getSnapshot().settings?.lastSave).toBeDefined();
  });

  it('can be dropped', async () => {
    const { google, laptop } = await setUp();
    await laptop.cloud.connect();
    loseConnection(google);
    await laptop.cloud.save();
    laptop.cloud.dropUpload();
    google.network.setOnline(true);
    await laptop.cloud.checkAutoSave();
    expect(savedFiles(google)).toHaveLength(0);
  });
});

describe('two computers', () => {
  it('offers the newer backup of the other one before saving', async () => {
    const { google, laptop } = await setUp();
    await laptop.cloud.connect();
    await laptop.cloud.save();
    const desktop = await openBrowser(google);
    await desktop.cloud.connect();
    await desktop.cloud.save();
    expect(savedFiles(google)).toHaveLength(1);
    const [offered] = desktop.cloud.getSnapshot().unseen;
    await importFromCloud(desktop, offered);

    // The desktop goes on, the laptop as well.
    const clock = createClock('2026-12-02T00:00:00.000Z');
    await desktop.workspace.database
      .table('manuscript')
      .update(PAPER_ID, { name: 'Desk', updatedAt: clock().toISOString() });
    await desktop.cloud.save();
    expect(desktop.cloud.getSnapshot().unseen).toHaveLength(0);
    expect(savedFiles(google)).toHaveLength(2);
    await laptop.workspace.database.table('project').put({
      id: 'project-1',
      name: 'Only on the laptop',
      createdAt: clock().toISOString(),
      updatedAt: clock().toISOString(),
      deletedAt: null,
    });
    await laptop.cloud.save();
    expect(savedFiles(google)).toHaveLength(2);
    const [fromDesk] = laptop.cloud.getSnapshot().unseen;
    const { plan } = await importFromCloud(laptop, fromDesk);
    expect(plan.entries.filter(({ decision }) => decision === 'ASK')).toEqual(
      [],
    );
    await laptop.cloud.save();
    expect(savedFiles(google)).toHaveLength(3);
    const all = await readAllRecords(laptop.workspace.database);
    expect(all.manuscript[0].name).toBe('Desk');
    expect(all.project.map(({ name }) => name)).toEqual(['Only on the laptop']);
  });

  it('saves without merging when told to, and asks about newer ones only', async () => {
    const { google, laptop } = await setUp();
    await laptop.cloud.connect();
    await laptop.cloud.save();
    const desktop = await openBrowser(google);
    await desktop.cloud.connect();
    await desktop.cloud.save({ ignoresUnseen: true });
    expect(savedFiles(google)).toHaveLength(2);
    await desktop.cloud.save();
    expect(savedFiles(google)).toHaveLength(3);
    await desktop.cloud.save();
    await laptop.cloud.save({ ignoresUnseen: true });
    await desktop.cloud.save();
    expect(desktop.cloud.getSnapshot().unseen).toHaveLength(1);
  });
});

describe('older backups', () => {
  it('all stay until the author says how many to keep', async () => {
    const { google, laptop } = await setUp();
    const desktop = await openBrowser(google);
    await desktop.cloud.connect();
    await desktop.cloud.save();
    const others = google.drive.addFile({ name: 'holiday.zip' });
    await laptop.cloud.connect();
    await laptop.cloud.save({ ignoresUnseen: true });
    for (let count = 0; count < 6; count += 1) await laptop.cloud.save();
    expect(savedFiles(google)).toHaveLength(8);

    await laptop.cloud.setKeep({ isOn: true, count: 5 });
    expect(savedFiles(google)).toHaveLength(8);
    await laptop.cloud.save();
    const { browserId } = await laptop.workspace.backup.getCloudState();
    const kept = savedFiles(google);
    expect(
      kept.filter(({ appProperties }) => appProperties.browserId === browserId),
    ).toHaveLength(5);
    // Neither the other computer's nor anything else of the author's.
    expect(kept).toHaveLength(6);
    expect(google.drive.isTrashed(others)).toBe(false);
    // In the trash, not gone.
    expect(google.drive.files.size).toBe(11);
  });

  it('does not call a save failed when tidying up fails', async () => {
    const { google, laptop } = await setUp();
    await laptop.cloud.connect();
    for (let count = 0; count < 6; count += 1) await laptop.cloud.save();
    await laptop.cloud.setKeep({ isOn: true, count: 5 });
    google.drive.interferences.push(({ method }) =>
      method === 'PATCH' ? { status: 400 } : undefined,
    );
    await laptop.cloud.save();
    expect(laptop.cloud.getSnapshot()).toMatchObject({
      error: null,
      remark: { isTidyingFailed: true },
    });
  });
});

describe('saving by itself', () => {
  const setUpAutoSave = async () => {
    const setup = await setUp();
    await setup.laptop.cloud.connect();
    await setup.laptop.cloud.save();
    return setup;
  };

  it('is off until it is switched on', async () => {
    const { google, laptop } = await setUpAutoSave();
    await editPaper(laptop, 'Changed');
    google.time.now += 45 * MINUTE;
    await laptop.cloud.checkAutoSave();
    expect(savedFiles(google)).toHaveLength(1);
    await laptop.cloud.setAutoSave({ isOn: true, everyMinutes: 30 });
    await laptop.cloud.checkAutoSave();
    expect(savedFiles(google)).toHaveLength(2);
  });

  it('saves after a change, and at most once in the interval', async () => {
    const { google, laptop } = await setUpAutoSave();
    await laptop.cloud.setAutoSave({ isOn: true, everyMinutes: 30 });
    google.time.now += 10 * MINUTE;
    await editPaper(laptop, 'Changed');
    await laptop.cloud.checkAutoSave();
    expect(savedFiles(google)).toHaveLength(1);
    google.time.now += 21 * MINUTE;
    await laptop.cloud.checkAutoSave();
    expect(savedFiles(google)).toHaveLength(2);
    google.time.now += 24 * 60 * MINUTE;
    await laptop.cloud.connect();
    await laptop.cloud.checkAutoSave();
    expect(savedFiles(google)).toHaveLength(2);
  });

  it('waits for the author when the other computer saved something newer', async () => {
    const { google, laptop } = await setUpAutoSave();
    const desktop = await openBrowser(google);
    await desktop.cloud.connect();
    await desktop.cloud.save({ ignoresUnseen: true });
    await laptop.cloud.setAutoSave({ isOn: true });
    await editPaper(laptop, 'Changed');
    google.time.now += 40 * MINUTE;
    await laptop.cloud.checkAutoSave();
    expect(savedFiles(google)).toHaveLength(2);
    expect(laptop.cloud.getSnapshot().unseen).toHaveLength(1);
  });

  it('saves at once when the author presses the button to continue', async () => {
    const { google, laptop } = await setUp();
    await laptop.cloud.connect({ savesNext: true });
    expect(savedFiles(google)).toHaveLength(1);
    google.identity.answer = 'DENY';
    await laptop.cloud.connect({ savesNext: true });
    expect(savedFiles(google)).toHaveLength(1);
  });

  it('does not open a window or hurry after a failure', async () => {
    const { google, laptop } = await setUpAutoSave();
    await laptop.cloud.setAutoSave({ isOn: true });
    await editPaper(laptop, 'Changed');
    google.time.now += 40 * MINUTE;
    google.drive.setQuota(0);
    await laptop.cloud.checkAutoSave();
    expect(laptop.cloud.getSnapshot().error).toEqual({ code: 'CLOUD_FULL' });
    const askedBefore = google.drive.requests.length;
    laptop.cloud.dropUpload();
    await laptop.cloud.checkAutoSave();
    expect(google.drive.requests).toHaveLength(askedBefore);
    google.time.now += 30 * MINUTE;
    await laptop.cloud.checkAutoSave();
    expect(laptop.cloud.getSnapshot().isConnected).toBe(false);
    expect(google.identity.requested).toHaveLength(1);
  });
});
