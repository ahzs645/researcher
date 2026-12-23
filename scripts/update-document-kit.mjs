#!/usr/bin/env node
// Pin the part of Document Kit that reads and writes reviewed Word files.
//
//   node scripts/update-document-kit.mjs [branch, tag or commit] [repository]
//
// The defaults are `main` of the repository on GitHub; a folder with a checkout
// works as the repository too. Like GraphKit (update-graph-kit.mjs), Document
// Kit is distributed by Git commit and needs a build. Only its `word-review`
// entry is packed, with its dependencies inside, so nothing else is installed.

import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_NAME = 'document-kit';
const ENTRY = 'word-review';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const frontend = join(root, 'packages/twenty-front');
const vendor = join(frontend, 'vendor');
const revision = process.argv[2] ?? 'main';
const repository =
  process.argv[3] ?? 'https://github.com/ahzs645/document-kit';
const work = mkdtempSync(join(tmpdir(), 'document-kit-'));

const run = (command, args, cwd) =>
  execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

try {
  const source = join(work, 'source');
  const staged = join(work, 'package');
  run('git', ['clone', '--quiet', repository, source], work);
  run('git', ['checkout', '--quiet', revision], source);
  const commit = run('git', ['rev-parse', '--short=12', 'HEAD'], source).trim();
  run('npm', ['ci', '--silent'], source);
  run('node', ['scripts/pack-entry.mjs', ENTRY, staged], source);
  const [{ filename }] = JSON.parse(run('npm', ['pack', '--json'], staged));

  mkdirSync(vendor, { recursive: true });
  for (const name of readdirSync(vendor)) {
    if (/^document-kit-.*\.tgz$/.test(name)) rmSync(join(vendor, name));
  }
  const vendored = `document-kit-${ENTRY}-${commit}.tgz`;
  cpSync(join(staged, filename), join(vendor, vendored));

  const manifestPath = join(frontend, 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.dependencies[PACKAGE_NAME] = `file:./vendor/${vendored}`;
  manifest.dependencies = Object.fromEntries(
    Object.entries(manifest.dependencies).sort(([first], [second]) =>
      first < second ? -1 : 1,
    ),
  );
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Pinned ${PACKAGE_NAME} at ${commit}. Now run: yarn install`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
