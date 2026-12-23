import {
  describeLocation,
  locatePassage,
  printedPages,
} from '@/local-db/research/revisions/passageLocation';

jest.mock('@react-pdf/renderer', () => ({ Text: 'TEXT', View: 'VIEW' }));

const paragraph = (top: number, lines: string[]) => ({
  type: 'TEXT',
  box: { top, height: lines.length * 12 },
  lines: lines.map((string, index) => ({
    string,
    ascent: 9,
    box: { y: index * 12, height: 12 },
  })),
});

const pages = printedPages({
  children: [
    {
      children: [
        paragraph(10, ['The loss rises with ', 'loading. It is ']),
        {
          type: 'VIEW',
          props: { lineNumbers: 'skip' },
          box: { top: 60, height: 20 },
          children: [paragraph(0, ['A cell'])],
        },
      ],
    },
    { children: [paragraph(10, ['14 % here.', 'It is all.'])] },
  ],
});

describe('locatePassage', () => {
  it('counts lines on from page to page, without tables', () => {
    expect(pages.map(({ firstLine }) => firstLine)).toEqual([1, 3]);
    expect(locatePassage('A cell', pages)).toBeNull();
  });

  it('finds a passage broken over lines and pages', () => {
    const location = locatePassage(
      'with loading.  It is 14\u00a0% here',
      pages,
    );
    expect(location).toEqual({
      page: 1,
      lastPage: 2,
      line: 1,
      lastLine: 3,
      isRepeated: false,
    });
    expect(describeLocation(location!)).toBe('Pages 1 to 2, lines 1 to 3');
  });

  it('says when the words stand in two places, or in none', () => {
    expect(locatePassage('It is', pages)?.isRepeated).toBe(true);
    expect(locatePassage('nowhere', pages)).toBeNull();
    expect(locatePassage('  ', pages)).toBeNull();
  });
});
