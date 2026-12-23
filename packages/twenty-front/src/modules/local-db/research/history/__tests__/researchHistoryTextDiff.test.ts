import {
  diffSequences,
  listReplacements,
} from '@/local-db/research/history/researchHistorySequenceDiff';
import {
  countChangedWords,
  diffText,
  diffWords,
} from '@/local-db/research/history/researchHistoryTextDiff';

const rebuild = (
  changes: ReturnType<typeof diffSequences<string>>,
  side: 'ADDED' | 'REMOVED',
) =>
  changes
    .filter(({ kind }) => kind === 'SAME' || kind === side)
    .flatMap(({ items }) => items);

describe('diffSequences', () => {
  it('rebuilds both sides of random edits, with no more edits than needed', () => {
    let seed = 7;
    const random = (limit: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % limit;
    };
    const longestCommon = (first: string[], second: string[]): number => {
      const row = new Array<number>(second.length + 1).fill(0);
      for (const item of first) {
        let diagonal = 0;
        second.forEach((other, index) => {
          const above = row[index + 1];
          row[index + 1] =
            item === other ? diagonal + 1 : Math.max(above, row[index]);
          diagonal = above;
        });
      }
      return row[second.length];
    };
    for (let round = 0; round < 400; round += 1) {
      const make = () =>
        Array.from({ length: random(14) }, () => String(random(4)));
      const before = make();
      const after = make();
      const changes = diffSequences(before, after);
      expect(rebuild(changes, 'REMOVED')).toEqual(before);
      expect(rebuild(changes, 'ADDED')).toEqual(after);
      const kept = changes
        .filter(({ kind }) => kind === 'SAME')
        .reduce((sum, { items }) => sum + items.length, 0);
      expect(kept).toBe(longestCommon(before, after));
    }
  });

  it('gives up on the shortest list for texts with little in common', () => {
    const before = Array.from({ length: 5000 }, (_, index) => `a${index}`);
    const after = Array.from({ length: 5000 }, (_, index) => `b${index}`);
    const [replacement] = listReplacements(diffSequences(before, after));
    expect(replacement.removed).toHaveLength(5000);
    expect(replacement.added).toHaveLength(5000);
  });
});

describe('word-level text changes', () => {
  it('marks only the changed words', () => {
    expect(diffWords('Dust travels far.', 'Dust often travels far.')).toEqual([
      { kind: 'SAME', text: 'Dust ' },
      { kind: 'ADDED', text: 'often ' },
      { kind: 'SAME', text: 'travels far.' },
    ]);
  });

  it('reads two changed words in a row as one change', () => {
    expect(
      diffWords(
        'The filter was dark grey after one day.',
        'The filter was pale brown after one day.',
      ),
    ).toEqual([
      { kind: 'SAME', text: 'The filter was ' },
      { kind: 'REMOVED', text: 'dark grey' },
      { kind: 'ADDED', text: 'pale brown' },
      { kind: 'SAME', text: ' after one day.' },
    ]);
  });

  it('changes a citation as a whole', () => {
    expect(
      diffWords(
        'Seen before [@li2017, p. 4] in cities.',
        'Seen before [@li2018, p. 4] in cities.',
      ),
    ).toContainEqual({ kind: 'REMOVED', text: '[@li2017, p. 4]' });
  });

  it('shows a rewritten sentence as old then new', () => {
    expect(
      diffWords(
        'Every sample was weighed twice.',
        'Our results do not support that claim at all.',
      ),
    ).toHaveLength(2);
  });

  it('keeps untouched paragraphs apart from changed ones', () => {
    const blocks = diffText(
      'One.\n\nTwo is here.\n\nThree.',
      'One.\n\nTwo was here.\n\nThree.',
    );
    expect(blocks.map(({ kind }) => kind)).toEqual(['SAME', 'CHANGED', 'SAME']);
  });

  it('counts changed words', () => {
    expect(countChangedWords('', 'Three new words')).toEqual({
      added: 3,
      removed: 0,
    });
    expect(countChangedWords('same', 'same')).toEqual({ added: 0, removed: 0 });
  });

  it('does not print an image pasted into the text', () => {
    const blocks = diffText(
      '',
      `![](data:image/png;base64,${'A'.repeat(5000)})`,
    );
    expect(JSON.stringify(blocks)).toContain('embedded image/png, 5 KB');
    expect(JSON.stringify(blocks)).not.toContain('AAAA');
  });
});
