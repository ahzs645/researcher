import {
  rewriteFigureKeys,
  rewriteFigureKeysInRecord,
} from '@/local-db/research/manuscript/manuscriptFigureKeyRewrite';

describe('rewriteFigureKeys', () => {
  it('rewrites citations and placements, and only whole keys', () => {
    expect(
      rewriteFigureKeys(
        'See [#fig-a] and [#fig-ab]. [[asset:fig-a]] fig-a [@fig-a]',
        new Map([['fig-a', 'fig-z']]),
      ),
    ).toBe('See [#fig-z] and [#fig-ab]. [[asset:fig-z]] fig-a [@fig-a]');
  });

  it('follows the ways a key resolves', () => {
    const replacements = new Map([['Arpes', 'bands']]);
    expect(rewriteFigureKeys('[#ARPES] [#fig:arpes]', replacements)).toBe(
      '[#bands] [#bands]',
    );
    expect(
      rewriteFigureKeys('[#arpes] [#fig:arpes]', replacements, ['fig:arpes']),
    ).toBe('[#bands] [#fig:arpes]');
  });

  it('can swap two keys and keeps special characters', () => {
    expect(
      rewriteFigureKeys(
        '[#a] [#b]',
        new Map([
          ['a', 'b'],
          ['b', '$&a'],
        ]),
      ),
    ).toBe('[#b] [#$&a]');
  });

  it('covers captions and tables', () => {
    expect(
      rewriteFigureKeysInRecord(
        'figure',
        { caption: 'As in [#a].', tableData: '| [#a] |', refKey: 'other' },
        new Map([['a', 'b']]),
      ),
    ).toEqual({ caption: 'As in [#b].', tableData: '| [#b] |' });
    expect(
      rewriteFigureKeysInRecord('figure', { caption: 'x' }, new Map()),
    ).toBeNull();
  });
});
