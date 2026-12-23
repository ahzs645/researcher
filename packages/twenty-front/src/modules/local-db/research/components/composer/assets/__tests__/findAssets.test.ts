import {
  filterAssets,
  findAssetProblems,
  findMentionedAssetIds,
  readableAssetTitle,
} from '@/local-db/research/components/composer/assets/findAssets';
import {
  type NumberedFigure,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

const asset = (values: Partial<NumberedFigure>): NumberedFigure => ({
  id: values.refKey ?? 'asset',
  number: '1',
  label: 'Fig. 1',
  crossRefLabel: 'Fig. 1',
  assetKind: 'FIGURE',
  imageUrl: 'data:image/png;base64,AAAA',
  imageSource: 'UPLOAD',
  caption: 'A curve',
  ...values,
});

const SECTIONS: SectionLike[] = [
  { id: 'one', name: 'Results', content: 'See [#curve] and [#sites].' },
];

const MENTIONED = new Set(['curve', 'sites']);

describe('findMentionedAssetIds', () => {
  it('reads references, but not the place an asset is put', () => {
    const assets = [asset({ refKey: 'curve' }), asset({ refKey: 'sites' })];
    expect(findMentionedAssetIds(assets, SECTIONS)).toEqual(MENTIONED);
    expect(
      findMentionedAssetIds(assets, [
        { id: 'two', name: 'Methods', content: '[[asset:curve]]' },
      ]).size,
    ).toBe(0);
  });
});

describe('readableAssetTitle', () => {
  it('shows symbols and references as they are printed', () => {
    expect(
      readableAssetTitle(
        asset({ caption: 'Loss above $\\tau$ 0.45, as in [#curve].\nMore' }),
        [asset({ refKey: 'curve' })],
      ),
    ).toBe('Loss above τ 0.45, as in Fig. 1.');
  });

  it('falls back to the name, and to nothing', () => {
    expect(readableAssetTitle(asset({ caption: ' ', name: 'Curve' }), [])).toBe(
      'Curve',
    );
    expect(readableAssetTitle(asset({ caption: null }), [])).toBe('');
  });
});

describe('findAssetProblems', () => {
  it('finds nothing wrong with a finished figure', () => {
    expect(findAssetProblems(asset({ refKey: 'curve' }), MENTIONED)).toEqual(
      [],
    );
  });

  it('names what is missing', () => {
    expect(
      findAssetProblems(
        asset({
          refKey: 'new',
          caption: '',
          imageUrl: '',
          imageSource: 'NONE',
        }),
        MENTIONED,
      ),
    ).toEqual(['No caption', 'No image yet', 'Not mentioned in the text']);
    expect(
      findAssetProblems(
        asset({ refKey: 'sites', assetKind: 'TABLE', imageUrl: '' }),
        MENTIONED,
      ),
    ).toEqual(['Empty table']);
  });

  it('does not ask an equation for a picture, a caption or a mention', () => {
    expect(
      findAssetProblems(
        asset({
          refKey: 'mass',
          assetKind: 'EQUATION',
          caption: '',
          imageUrl: '',
          equationLatex: 'E = m c^2',
        }),
        MENTIONED,
      ),
    ).toEqual([]);
  });
});

describe('filterAssets', () => {
  const assets = [
    asset({ refKey: 'curve', label: 'Fig. 1' }),
    asset({
      refKey: 'sites',
      label: 'Table 1',
      assetKind: 'TABLE',
      imageUrl: '',
    }),
    asset({ refKey: 'lonely', label: 'Fig. 2', caption: 'Two towns' }),
  ];
  const keys = (filter: Parameters<typeof filterAssets>[2]) =>
    filterAssets(assets, MENTIONED, filter).map(({ refKey }) => refKey);

  it('searches number, title and key', () => {
    const base = { kind: 'ALL', isOnlyProblems: false };
    expect(keys({ ...base, search: 'fig. 2' })).toEqual(['lonely']);
    expect(keys({ ...base, search: 'TOWNS' })).toEqual(['lonely']);
    expect(keys({ ...base, search: 'sites' })).toEqual(['sites']);
  });

  it('filters by kind and by what needs work', () => {
    expect(keys({ search: '', kind: 'TABLE', isOnlyProblems: false })).toEqual([
      'sites',
    ]);
    expect(keys({ search: '', kind: 'ALL', isOnlyProblems: true })).toEqual([
      'sites',
      'lonely',
    ]);
  });
});
