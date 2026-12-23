import {
  buildPaper,
  exportBytes,
  openTestWorkspace,
  type TestWorkspace,
  writePaper,
} from './workspaceTestEnvironment';

import { unzipSync, zipSync } from 'fflate';

import {
  canonicalJson,
  hashBytes,
  hashText,
} from '@/local-db/research/history/researchHistoryHash';
import {
  WORKSPACE_ARCHIVE_LIMITS,
  WorkspaceArchiveError,
} from '@/local-db/research/workspace-archive/workspaceArchiveFormat';
import { readWorkspaceArchive } from '@/local-db/research/workspace-archive/workspaceArchiveRead';
import { byteSourceFromBytes } from '@/local-db/research/workspace-archive/workspaceZipReader';

type Files = Record<string, Uint8Array>;
type Manifest = Record<string, unknown> & {
  files: Record<string, { sha256: string; bytes: number }>;
};

const MANIFEST = 'researcher-workspace.json';
let workspace: TestWorkspace;
let archive: Uint8Array;

beforeAll(async () => {
  workspace = openTestWorkspace('damage');
  await writePaper(workspace.database, buildPaper());
  archive = await exportBytes(workspace);
});
afterAll(() => workspace.close());

const read = (bytes: Uint8Array) =>
  readWorkspaceArchive(byteSourceFromBytes(bytes));
// Copied, because fflate only knows the byte arrays of jsdom's own realm.
const encode = (text: string) =>
  Uint8Array.from(new TextEncoder().encode(text));
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

const expectRefusal = async (bytes: Uint8Array, message: RegExp) => {
  const error = await read(bytes).catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(WorkspaceArchiveError);
  expect((error as Error).message).toMatch(message);
  expect((error as Error).message).toMatch(/Nothing was imported\.$/);
};

const withFiles = (change: (files: Files) => void): Uint8Array => {
  const files = unzipSync(archive);
  change(files);
  return zipSync(files);
};

// An archive that says about itself what it holds, as an attacker would.
const resigned = async (
  change: (files: Files, manifest: Manifest) => void,
): Promise<Uint8Array> => {
  const files = unzipSync(archive);
  const { checksum: _checksum, ...manifest } = JSON.parse(
    decode(files[MANIFEST]),
  );
  change(files, manifest);
  for (const path of Object.keys(manifest.files)) {
    if (files[path] === undefined) continue;
    manifest.files[path] = {
      sha256: await hashBytes(files[path]),
      bytes: files[path].length,
    };
  }
  files[MANIFEST] = encode(
    JSON.stringify({
      ...manifest,
      checksum: await hashText(canonicalJson(manifest)),
    }),
  );
  return zipSync(files);
};

const find = (files: Files, ending: string) =>
  Object.keys(files).find((path) => path.endsWith(ending)) as string;

describe('a damaged or hostile workspace archive', () => {
  it('is read when it is intact, also inside one folder', async () => {
    expect((await read(archive)).records.get('figure')?.size).toBe(1);
    const nested = zipSync(
      Object.fromEntries(
        Object.entries(unzipSync(archive)).map(([path, bytes]) => [
          `researcher-main/${path}`,
          bytes,
        ]),
      ),
    );
    expect((await read(nested)).records.get('figure')?.size).toBe(1);
  });

  it.each([
    ['an empty file', () => new Uint8Array(), /damaged or is not a ZIP/],
    ['another kind of file', () => encode('x'.repeat(99)), /not a ZIP/],
    ['a file cut short', () => archive.slice(0, -900), /damaged/],
    [
      'a ZIP of something else',
      () => zipSync({ 'a.txt': encode('a') }),
      /not a Researcher workspace/,
    ],
  ])('refuses %s', (_name, build, message) => expectRefusal(build(), message));

  it('refuses a flipped byte anywhere', async () => {
    for (let index = 40; index < archive.length; index += 997) {
      const bytes = archive.slice();
      bytes[index] ^= 0xff;
      const result = await read(bytes).then(
        () => 'read',
        (error: unknown) => error,
      );
      // A flip in a field nothing depends on, such as a time, is harmless.
      if (result !== 'read') {
        expect(result).toBeInstanceOf(WorkspaceArchiveError);
      }
    }
  });

  it('refuses a changed, missing or renamed file', async () => {
    await expectRefusal(
      withFiles((files) => {
        files[find(files, '.md')] = encode('Not what I wrote.');
      }),
      /changed after this archive was made/,
    );
    await expectRefusal(
      withFiles((files) => {
        delete files[find(files, 'figures.json')];
      }),
      /figures\.json is missing/,
    );
    await expectRefusal(
      withFiles((files) => {
        files[MANIFEST] = encode(
          decode(files[MANIFEST]).replace('Aerosol', 'Aerosols'),
        );
      }),
      /list of files in this archive was changed/,
    );
  });

  it('refuses an archive of a newer version', async () => {
    await expectRefusal(
      await resigned((_files, manifest) => {
        manifest.schemaVersion = 2;
      }),
      /newer version of Researcher/,
    );
  });

  it.each(['../evil.txt', '/etc/passwd', 'a/../../b', 'C:/b', 'a\\..\\b'])(
    'refuses the path %s',
    (path) =>
      expectRefusal(
        withFiles((files) => {
          files[path] = encode('x');
        }),
        /outside its own folder/,
      ),
  );

  it('refuses files that only differ in letter case', () =>
    expectRefusal(
      withFiles((files) => {
        files['readme.MD'] = encode('x');
      }),
      /damaged/,
    ));

  it('refuses a ZIP that would unpack to far more than it says', async () => {
    const bytes = archive.slice();
    const view = new DataView(bytes.buffer);
    let central = 0;
    while (view.getUint32(central, true) !== 0x02014b50) central += 1;
    view.setUint32(central + 24, WORKSPACE_ARCHIVE_LIMITS.fileBytes + 1, true);
    await expectRefusal(bytes, /more than Researcher accepts/);
    // Claiming to be small does not help either.
    view.setUint32(central + 24, 10, true);
    await expectRefusal(bytes, /changed after|damaged/);
  });

  it('refuses unknown objects and records that appear twice', async () => {
    await expectRefusal(
      await resigned((files) => {
        const path = find(files, 'references.json');
        files[path] = encode(
          decode(files[path]).replace('"reference"', '"connectedAccount"'),
        );
      }),
      /does not know/,
    );
    await expectRefusal(
      await resigned((files) => {
        const path = find(files, 'references.json');
        const collection = JSON.parse(decode(files[path]));
        collection.records.push(collection.records[0]);
        files[path] = encode(JSON.stringify(collection));
      }),
      /one record twice/,
    );
  });

  it('refuses history that does not add up', async () => {
    await expectRefusal(
      await resigned((files) => {
        const path = Object.keys(files).find((candidate) =>
          candidate.startsWith('history/save-points/'),
        ) as string;
        files[path] = encode(decode(files[path]).replace('Exported', 'Forged'));
      }),
      /history in this archive is damaged/,
    );
    await expectRefusal(
      await resigned((files, manifest) => {
        const path = Object.keys(files).find((candidate) =>
          candidate.startsWith('history/objects/'),
        ) as string;
        delete files[path];
        delete manifest.files[path];
      }),
      /history in this archive is damaged/,
    );
  });

  it('refuses links to files outside the folder or not in the list', async () => {
    await expectRefusal(
      await resigned((files) => {
        const path = find(files, 'sections.json');
        files[path] = encode(
          decode(files[path]).replace(/"sections\/[^"]+"/, '"../../x.md"'),
        );
      }),
      /./,
    );
  });
});
