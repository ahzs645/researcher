import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';

const LOCAL_DB = join(__dirname, '../../../..');

// The files it writes, which open in a browser of their own.
const NOT_A_SCREEN = ['research/manuscript/manuscriptHtmlExport.ts'];

const sourceFiles = readdirSync(LOCAL_DB, {
  recursive: true,
  withFileTypes: true,
})
  .filter(
    (entry) =>
      entry.isFile() &&
      /\.tsx?$/.test(entry.name) &&
      !entry.parentPath.includes('__tests__'),
  )
  .map((entry) => {
    const path = join(entry.parentPath, entry.name);
    return {
      name: relative(LOCAL_DB, path).replaceAll('\\', '/'),
      source: readFileSync(path, 'utf8'),
    };
  })
  .filter(({ name }) => !NOT_A_SCREEN.includes(name));

const filesWith = (pattern: RegExp, exceptions: string[] = []): string[] =>
  sourceFiles
    .filter(
      ({ name, source }) => !exceptions.includes(name) && pattern.test(source),
    )
    .map(({ name }) => name);

// See INTERFACE.md: each of these has a shared part to use in its place.
describe('the rules of the research screens', () => {
  it('reads the screens at all', () => {
    expect(sourceFiles.length).toBeGreaterThan(300);
  });

  it('has no fold-out with a triangle', () => {
    expect(
      filesWith(/<\/?(details|summary)\b|styled\.(details|summary)\b/),
    ).toEqual([]);
    expect(filesWith(/[▸▾▶▼►◀◂▴▲△▽▷◁⏵⏷]/u)).toEqual([]);
  });

  it('has no coloured bar down the left edge of a row, a card or a note', () => {
    // The HTML and PDF files keep the rules beside their quotations.
    expect(
      filesWith(/border-left: [2-9]px|box-shadow:[^;]*inset [1-9]px 0/s, [
        'research/manuscript/manuscriptHtmlStyles.ts',
      ]),
    ).toEqual([]);
  });

  it('has one kind of list', () => {
    expect(
      filesWith(/<select\b|styled\.select\b/, [
        'research/components/interface/ResearchSelect.tsx',
      ]),
    ).toEqual([]);
  });

  it('gives a filled or outlined button its height', () => {
    // The chart editor's toolbar follows the editor it belongs to.
    const small = sourceFiles
      .filter(({ name }) => !name.includes('GraphKit'))
      .filter(({ source }) =>
        [...source.matchAll(/<Button\b(.*?)\n\s*\/>/gs)].some(
          ([, props]) =>
            /variant="(primary|secondary)"/.test(props) &&
            /size="small"/.test(props),
        ),
      )
      .map(({ name }) => name);
    expect(small).toEqual([]);
  });
});
