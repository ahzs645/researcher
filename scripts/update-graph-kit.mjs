#!/usr/bin/env node
// Pin GraphKit, the chart library behind Researcher's publication figures.
//
//   node scripts/update-graph-kit.mjs [branch, tag or commit] [repository]
//
// The defaults are `main` of the repository on GitHub; a folder with a checkout
// works as the repository too.
//
// GraphKit is distributed by Git commit, not by npm, and its repository holds
// no build output. A Git dependency would make every install clone and compile
// it, which this workspace's `enableScripts: false` does not allow. So the
// compiled package is packed here once and kept in the repository; the commit
// it was built from is in the file name and in the lockfile.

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

const PACKAGE_NAME = '@ahzs645/graph-kit';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const frontend = join(root, 'packages/twenty-front');
const vendor = join(frontend, 'vendor');
const revision = process.argv[2] ?? 'main';
const repository = process.argv[3] ?? 'https://github.com/ahzs645/graph-kit';
const work = mkdtempSync(join(tmpdir(), 'graph-kit-'));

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
  run('npm', ['run', 'build', '--silent'], source);

  // Staged on its own because the source ignores `dist`, and so would `npm pack`.
  mkdirSync(staged);
  for (const entry of ['dist', 'package.json', 'README.md']) {
    cpSync(join(source, entry), join(staged, entry), { recursive: true });
  }
  // It is compiled already, and its `prepare` script would look for the source.
  const [{ filename }] = JSON.parse(
    run('npm', ['pack', '--json', '--ignore-scripts'], staged),
  );

  mkdirSync(vendor, { recursive: true });
  for (const name of readdirSync(vendor)) {
    if (/^graph-kit-.*\.tgz$/.test(name)) rmSync(join(vendor, name));
  }
  const vendored = `graph-kit-${commit}.tgz`;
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
