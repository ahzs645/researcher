import {
  blobBytes,
  buildPaper,
  editRecord,
  openTestWorkspace,
  readAllRecords,
  type TestWorkspace,
  writePaper,
} from './workspaceTestEnvironment';

import { hashBytes } from '@/local-db/research/history/researchHistoryHash';
import {
  readWorkspaceArchive,
  readWorkspaceFiles,
} from '@/local-db/research/workspace-archive/workspaceArchiveRead';
import { byteSourceFromBytes } from '@/local-db/research/workspace-archive/workspaceZipReader';
import {
  backUpStoredWorkspace,
  backUpWorkspaceToFolder,
  readBackupStatus,
} from '@/local-db/research/workspace-archive/workspaceBackup';
import {
  checkWorkspaceFolder,
  findWorkspaceFolder,
  openWorkspaceFolder,
} from '@/local-db/research/workspace-archive/workspaceFolder';
import {
  applyWorkspaceImport,
  reviewWorkspaceImport,
} from '@/local-db/research/workspace-archive/workspaceImport';

// A folder on disk, as far as the code can tell.
class FakeFolder {
  readonly folders = new Map<string, FakeFolder>();
  readonly files = new Map<string, Uint8Array>();
  writes: string[] = [];

  constructor(readonly name: string) {}

  async *keys() {
    yield* this.folders.keys();
    yield* this.files.keys();
  }

  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    const folder = this.folders.get(name);
    if (folder !== undefined) return folder;
    if (options?.create !== true) throw new DOMException('', 'NotFoundError');
    const created = new FakeFolder(name);
    created.writes = this.writes;
    this.folders.set(name, created);
    return created;
  }

  async getFileHandle(name: string, options?: { create?: boolean }) {
    if (!this.files.has(name) && options?.create !== true) {
      throw new DOMException('', 'NotFoundError');
    }
    return {
      getFile: async () => {
        const bytes = this.files.get(name) as Uint8Array;
        return {
          size: bytes.length,
          arrayBuffer: async () => Uint8Array.from(bytes).buffer,
        };
      },
      createWritable: async () => {
        let written = new Uint8Array();
        return {
          write: async (bytes: Uint8Array) => {
            written = Uint8Array.from(bytes);
          },
          close: async () => {
            this.files.set(name, written);
            this.writes.push(name);
          },
        };
      },
    };
  }

  async removeEntry(name: string) {
    const folder = this.folders.get(name);
    if (folder !== undefined && folder.folders.size + folder.files.size > 0) {
      throw new DOMException('', 'InvalidModificationError');
    }
    if (!this.folders.delete(name) && !this.files.delete(name)) {
      throw new DOMException('', 'NotFoundError');
    }
  }

  listFiles(prefix = ''): Map<string, Uint8Array> {
    return new Map([
      ...[...this.files].map(
        ([name, bytes]) => [`${prefix}${name}`, bytes] as const,
      ),
      ...[...this.folders].flatMap(([name, folder]) => [
        ...folder.listFiles(`${prefix}${name}/`),
      ]),
    ]);
  }

  put(path: string, text: string) {
    const parts = path.split('/');
    const name = parts.pop() as string;
    let folder: FakeFolder = this;
    for (const part of parts) {
      const next = folder.folders.get(part) ?? new FakeFolder(part);
      next.writes = this.writes;
      folder.folders.set(part, next);
      folder = next;
    }
    folder.files.set(name, Uint8Array.from(Buffer.from(text)));
  }
}

const asHandle = (folder: FakeFolder) =>
  folder as unknown as FileSystemDirectoryHandle;

let workspaceCount = 0;
const opened: TestWorkspace[] = [];
const openWorkspace = async (withPaper = true) => {
  workspaceCount += 1;
  const workspace = openTestWorkspace(`folder-${workspaceCount}`);
  opened.push(workspace);
  if (withPaper) await writePaper(workspace.database, buildPaper());
  return workspace;
};
afterAll(() => opened.forEach((workspace) => workspace.close()));

const save = async (workspace: TestWorkspace, chosen: FakeFolder) => {
  const folder = await findWorkspaceFolder(asHandle(chosen));
  const check = await checkWorkspaceFolder(
    folder,
    (await workspace.backup.getFolder())?.manifestChecksum,
  );
  chosen.writes.length = 0;
  await backUpWorkspaceToFolder({
    stores: workspace,
    chosen: asHandle(chosen),
    folder,
    check,
  });
  return { check, folder };
};

const pathOf = (folder: FakeFolder, pattern: RegExp): string => {
  const path = [...folder.listFiles().keys()].find((name) =>
    pattern.test(name),
  );
  if (path === undefined) throw new Error(`No file like ${String(pattern)}`);
  return path;
};

describe('saving a workspace to a folder', () => {
  it('writes only what changed, and leaves other files alone', async () => {
    const workspace = await openWorkspace();
    const folder = new FakeFolder('thesis');
    folder.put('.git/HEAD', 'ref: refs/heads/main');
    await save(workspace, folder);
    expect(folder.files.has('researcher-workspace.json')).toBe(true);

    await save(workspace, folder);
    expect(folder.writes).toEqual([]);

    const imagePath = pathOf(folder, /figures\/.*\.png$/);
    folder.put('papers/my-notes.txt', 'mine');
    folder.put(`${imagePath.replace(/[^/]+$/, '')}mine.txt`, 'mine too');
    await editRecord(workspace, 'figure', 'figure-1', {
      imageUrl: null,
      imageSource: 'NONE',
    });
    await save(workspace, folder);
    const paths = [...folder.listFiles().keys()];
    expect(paths).not.toContain(imagePath);
    expect(paths).toContain('papers/my-notes.txt');
    expect(paths.some((path) => path.endsWith('/mine.txt'))).toBe(true);
    expect(paths).toContain('.git/HEAD');
    expect(folder.writes.some((name) => name.endsWith('.md'))).toBe(false);
  });

  it('uses a folder of its own next to other files', async () => {
    const workspace = await openWorkspace();
    const folder = new FakeFolder('thesis');
    folder.put('README.md', '# Thesis');
    const { folder: used } = await save(workspace, folder);
    expect(used.label).toBe('thesis/researcher-workspace');
    expect([...folder.files.keys()]).toEqual(['README.md']);
    expect(Buffer.from(folder.files.get('README.md')!).toString()).toBe(
      '# Thesis',
    );

    const other = new FakeFolder('thesis');
    other.put('README.md', '# Thesis');
    other.put('researcher-workspace/notes.txt', 'mine');
    await expect(findWorkspaceFolder(asHandle(other))).rejects.toThrow(
      'already holds other files',
    );
  });

  it('notices edits and versions that came from elsewhere', async () => {
    const workspace = await openWorkspace();
    const folder = new FakeFolder('thesis');
    const first = await save(workspace, folder);
    expect(first.check).toEqual({ isUnknownVersion: false, editedPaths: [] });

    const sectionPath = pathOf(folder, /sections\/.*\.md$/);
    folder.put(sectionPath, 'Edited in another program.');
    const known = (await workspace.backup.getFolder())?.manifestChecksum;
    expect(await checkWorkspaceFolder(first.folder, known)).toMatchObject({
      isUnknownVersion: false,
      editedPaths: [sectionPath],
    });
    const other = await openWorkspace(false);
    expect(
      await checkWorkspaceFolder(
        first.folder,
        (await other.backup.getFolder())?.manifestChecksum,
      ),
    ).toMatchObject({ isUnknownVersion: true });

    // An edited file that is no longer needed is still not the app's to delete.
    await editRecord(workspace, 'manuscriptSection', 'section-1', {
      name: 'Renamed',
    });
    await save(workspace, folder);
    expect([...folder.listFiles().keys()]).toContain(sectionPath);

    folder.put('researcher-workspace.json', '<<<<<<< HEAD');
    await expect(checkWorkspaceFolder(first.folder, known)).rejects.toThrow(
      'Git merge',
    );
  });

  it('can be imported from', async () => {
    const workspace = await openWorkspace();
    const folder = new FakeFolder('thesis');
    const { folder: used } = await save(workspace, folder);
    folder.put('papers/my-notes.txt', 'mine');

    const other = await openWorkspace(false);
    await applyWorkspaceImport({
      stores: other,
      review: await reviewWorkspaceImport(
        other,
        await readWorkspaceFiles(await openWorkspaceFolder(used)),
      ),
      choices: new Map(),
      sourceName: 'thesis',
    });
    expect(await readAllRecords(other.database)).toEqual(
      await readAllRecords(workspace.database),
    );

    folder.put(pathOf(folder, /sections\/.*\.md$/), 'Edited elsewhere.');
    await expect(
      readWorkspaceFiles(await openWorkspaceFolder(used)),
    ).rejects.toThrow('was changed after');
    await expect(
      openWorkspaceFolder({
        directory: asHandle(new FakeFolder('empty')),
        label: 'empty',
      }),
    ).rejects.toThrow('does not hold');
  });
});

describe('the last backup', () => {
  it('knows whether anything changed since', async () => {
    const workspace = await openWorkspace();
    expect(await readBackupStatus(workspace)).toEqual({
      hasChanges: true,
      hasPapers: true,
    });
    const folder = new FakeFolder('thesis');
    await save(workspace, folder);
    expect(await readBackupStatus(workspace)).toMatchObject({
      hasChanges: false,
      lastBackup: { folderName: 'thesis' },
    });
    await editRecord(workspace, 'reference', 'reference-1', { name: 'New' });
    expect(await readBackupStatus(workspace)).toMatchObject({
      hasChanges: true,
    });
  });

  it('can be made of a workspace that is not open', async () => {
    const workspace = await openWorkspace();
    const before = await readAllRecords(workspace.database);
    workspace.close();
    const { zip, filename } = await backUpStoredWorkspace(workspace.name);
    expect(filename).toMatch(/^researcher-workspace-\d{4}-\d\d-\d\d\.zip$/);
    const bytes = await blobBytes(zip);
    expect(await hashBytes(bytes)).toHaveLength(64);

    const other = await openWorkspace(false);
    const review = await reviewWorkspaceImport(
      other,
      await readWorkspaceArchive(byteSourceFromBytes(bytes)),
    );
    await applyWorkspaceImport({
      stores: other,
      review,
      choices: new Map(),
      sourceName: filename,
    });
    expect(await readAllRecords(other.database)).toEqual(before);
    await expect(backUpStoredWorkspace('no-such-workspace')).rejects.toThrow(
      'no workspace',
    );
  });
});
