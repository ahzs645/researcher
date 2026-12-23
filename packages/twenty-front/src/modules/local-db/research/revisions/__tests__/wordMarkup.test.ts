import { TextDecoder, TextEncoder } from 'util';

import { strFromU8, unzipSync } from 'fflate';

import { createWordMarkup } from '@/local-db/research/revisions/markup/wordMarkup';
import {
  comparableWordText,
  resolvedWordText,
} from '@/local-db/research/revisions/markup/wordMarkupCheck';
import { openWordPackage } from '@/local-db/research/revisions/markup/wordPackage';

import { text, type WordBlock, wordFile } from './wordFixture';

Object.assign(globalThis, { TextDecoder, TextEncoder });

const STAMP = { author: 'Authors', date: '2026-01-02T03:04:05Z' };

const markUp = async (before: WordBlock[], after: WordBlock[]) => {
  const old = await wordFile(before);
  const current = await wordFile(after);
  const { bytes, isExact } = createWordMarkup(old, current, STAMP);
  expect(resolvedWordText(bytes, 'ACCEPT')).toBe(
    comparableWordText(openWordPackage(current)),
  );
  expect(resolvedWordText(bytes, 'REJECT')).toBe(
    comparableWordText(openWordPackage(old)),
  );
  expect(isExact).toBe(true);
  const files = unzipSync(bytes);
  return { files, xml: strFromU8(files['word/document.xml']) };
};

const written = (xml: string, element: 'ins' | 'del'): string[] =>
  [
    ...xml.matchAll(
      new RegExp(`<w:${element} [^>]*>(.*?)</w:${element}>`, 'g'),
    ),
  ].map((match) => match[1].replace(/<[^>]+>/g, ''));

describe('createWordMarkup', () => {
  it('tracks the words that changed and leaves the rest alone', async () => {
    const { xml } = await markUp(
      [text('The loss is 14 % on dark filters.'), text('Same.')],
      [text('The loss is 21 % on dark filters.'), text('Same.')],
    );
    expect(written(xml, 'del')).toEqual(['14']);
    expect(written(xml, 'ins')).toEqual(['21']);
    expect(xml).toContain('w:author="Authors"');
    expect(xml).toContain('<w:delText');
  });

  it('marks nothing when nothing changed', async () => {
    const blocks = [text('One.'), text('Two.', { level: 1 })];
    const { xml } = await markUp(blocks, blocks);
    expect(xml).not.toMatch(/<w:(ins|del|pPrChange) /);
  });

  it('keeps raised text and equations whole', async () => {
    const { xml } = await markUp(
      [text('Area in cm^2 with $a=1$ throughout the whole paper.')],
      [text('Area in cm^3 with $a=2$ throughout the whole paper.')],
    );
    expect(written(xml, 'del')).toEqual(['2', 'a=1']);
    expect(written(xml, 'ins')).toEqual(['3', 'a=2']);
  });

  it('tracks a heading that moved to another level', async () => {
    const { xml } = await markUp(
      [text('Methods', { level: 1 }), text('End.')],
      [text('Methods', { level: 2 }), text('End.')],
    );
    expect(xml).toContain('<w:pPrChange ');
  });

  it('tracks numbered equations, pictures and links', async () => {
    const { files, xml } = await markUp(
      [
        { kind: 'equation', text: 'y=x', label: '(1)' },
        { kind: 'picture', bytes: [1, 2, 3] },
        { kind: 'link', text: 'the archive', href: 'https://example.org/old' },
      ],
      [
        { kind: 'equation', text: 'y=2x', label: '(1)' },
        { kind: 'picture', bytes: [4, 5, 6] },
        { kind: 'link', text: 'the archive', href: 'https://example.org/new' },
      ],
    );
    expect(written(xml, 'del')).toContain('y=x');
    expect(xml.match(/<w:drawing>/g)).toHaveLength(2);
    expect(
      Object.keys(files).filter((name) => /^word\/media\/./.test(name)),
    ).toHaveLength(2);
    expect(strFromU8(files['word/_rels/document.xml.rels'])).toContain(
      'https://example.org/old',
    );
  });

  it('tracks cells, and rows added and removed', async () => {
    const head = ['Site', 'Loss', 'Filters'];
    const { xml } = await markUp(
      [
        text('Before the table.'),
        {
          kind: 'table',
          rows: [head, ['Quito', '14', '30'], ['Delhi', '9', '12']],
        },
        text('After.'),
      ],
      [
        text('Before the table.'),
        {
          kind: 'table',
          rows: [head, ['Quito', '15', '30'], ['Lima', '2', '88']],
        },
        text('After.'),
      ],
    );
    expect(xml.match(/<w:tr>/g)).toHaveLength(4);
    expect(written(xml, 'del')).toContain('14');
    expect(xml).toMatch(/<w:trPr>.*?<w:ins /);
  });

  it('replaces a table whose columns changed, without joining the two', async () => {
    const { xml } = await markUp(
      [{ kind: 'table', rows: [['a', 'b']] }, text('End.')],
      [{ kind: 'table', rows: [['a', 'b', 'c']] }, text('End.')],
    );
    expect(xml).not.toContain('</w:tbl><w:tbl>');
  });

  it.each([
    ['added', 1, 3],
    ['removed', 3, 1],
    ['replaced', 2, 2],
  ])('handles last paragraphs that were %s', async (_name, old, current) => {
    const ends = (count: number, word: string) =>
      Array.from({ length: count }, (_, index) =>
        text(
          index === 0 ? 'First reference, kept.' : `${word} number ${index}.`,
          index === count - 1 && count > 2 ? { level: 1 } : {},
        ),
      );
    await markUp(ends(old, 'Older'), ends(current, 'Newer'));
  });

  it('keeps lists apart when one is put before another', async () => {
    const { files } = await markUp(
      [
        { kind: 'item', text: 'Weigh the filter', list: 1 },
        { kind: 'item', text: 'Scan the filter', list: 1 },
        text('Then the second list.'),
        { kind: 'item', text: 'Something altogether removed', list: 2 },
        text('End.'),
      ],
      [
        { kind: 'item', text: 'A new list', list: 1 },
        text('Then the older one.'),
        { kind: 'item', text: 'Weigh the filter', list: 2 },
        { kind: 'item', text: 'Scan the filter twice', list: 2 },
        text('End.'),
      ],
    );
    const numbering = strFromU8(files['word/numbering.xml']);
    const ids = [...numbering.matchAll(/<w:num [^>]*w:numId="(\d+)"/g)].map(
      (match) => match[1],
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives both versions back whatever was changed', async () => {
    // A fixed sequence, so a failure can be repeated.
    let seed = 7;
    const next = (limit: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % limit;
    };
    const words =
      'filter loss of light at the site rises with $x$ and cm^2'.split(' ');
    const sentence = () =>
      Array.from({ length: 3 + next(9) }, () => words[next(words.length)]).join(
        ' ',
      );
    const block = (): WordBlock => {
      switch (next(8)) {
        case 0:
          return text(sentence(), { level: 1 });
        case 1:
          return { kind: 'item', text: sentence(), list: 1 + next(2) };
        case 2:
          return {
            kind: 'link',
            text: sentence(),
            href: `https://e.org/${next(3)}`,
          };
        case 3:
          return {
            kind: 'equation',
            text: `y=${next(4)}`,
            label: `(${next(3)})`,
          };
        case 4:
          return { kind: 'picture', bytes: [next(3), 1] };
        case 5: {
          const columns = 1 + next(3);
          return {
            kind: 'table',
            rows: Array.from({ length: 1 + next(4) }, () =>
              Array.from({ length: columns }, sentence),
            ),
          };
        }
        default:
          return text(sentence());
      }
    };
    for (let round = 0; round < 25; round += 1) {
      const before = Array.from({ length: 2 + next(8) }, block);
      const after = before.flatMap((item) =>
        next(4) === 0 ? [] : next(3) === 0 ? [item, block()] : [item],
      );
      if (after.length === 0) after.push(block());
      // Word itself cannot end on a table.
      before.push(text(sentence()));
      after.push(text(sentence()));
      await markUp(before, after);
    }
  }, 30000);
});
