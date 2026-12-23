import { buildPaper, PNG_DATA_URL } from './historyTestEnvironment';

import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  comparePapers,
  type RecordChange,
} from '@/local-db/research/history/researchHistoryCompare';
import { describeChartChanges } from '@/local-db/research/history/researchHistoryChartDiff';
import { type PaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';

const patch = (
  paper: PaperRecords,
  objectName: string,
  id: string,
  changes: Record<string, unknown>,
): PaperRecords => ({
  ...paper,
  [objectName]: paper[objectName].map((record) =>
    record.id === id ? { ...record, ...changes } : record,
  ),
});

const changesOf = (
  before: PaperRecords,
  after: PaperRecords,
  objectName: string,
): RecordChange[] =>
  comparePapers(before, after).groups.find(
    (group) => group.objectName === objectName,
  )?.changes ?? [];

const section = (id: string, orderIndex: number, placement = 'MAIN') =>
  ({
    id,
    name: id,
    orderIndex,
    placement,
    content: id,
  }) as DataSourceRecord;

const chart = (changes: Record<string, unknown> = {}) => ({
  kind: 'xy',
  version: 1,
  series: [
    {
      name: 'Addis Ababa',
      color: 'red',
      points: [
        [1, 2],
        [2, 3],
        [3, 4],
      ],
    },
    { name: 'Delhi', points: [[1, 5]] },
  ],
  options: { title: 'Absorption', view: 'scatter' },
  ...changes,
});

describe('comparePapers', () => {
  it('finds nothing between a paper and itself', () => {
    expect(comparePapers(buildPaper(), buildPaper()).groups).toEqual([]);
  });

  it('ignores bookkeeping', () => {
    const paper = buildPaper();
    const later = patch(paper, 'manuscriptSection', 'section-1', {
      updatedAt: '2027-01-01',
      wordCount: 99,
      notes: '',
    });
    expect(comparePapers(paper, later).groups).toEqual([]);
  });

  it('reports text, renamed, added and removed sections', () => {
    const paper = buildPaper();
    const later = patch(paper, 'manuscriptSection', 'section-1', {
      name: 'Background',
      content: 'Dust travels very far.',
    });
    later.manuscriptSection = [
      later.manuscriptSection[0],
      section('section-new', 2),
    ];
    const changes = changesOf(paper, later, 'manuscriptSection');
    expect(changes.map(({ status, title }) => [status, title])).toEqual([
      ['CHANGED', 'Background'],
      ['ADDED', 'section-new'],
      ['REMOVED', 'Methods'],
    ]);
    expect(changes[0].fields).toEqual([
      {
        kind: 'VALUE',
        field: 'name',
        label: 'Section title',
        before: 'Introduction',
        after: 'Background',
      },
      {
        kind: 'TEXT',
        field: 'content',
        label: 'Text',
        before: 'Dust travels far.',
        after: 'Dust travels very far.',
      },
    ]);
  });

  it('reports the one section that moved, not those that shifted', () => {
    const before = {
      manuscriptSection: [
        section('a', 0),
        section('b', 1),
        section('c', 2),
        section('d', 3),
      ],
    };
    const moved = {
      manuscriptSection: [
        section('b', 0),
        section('c', 1),
        section('d', 2),
        section('a', 3),
      ],
    };
    expect(changesOf(before, moved, 'manuscriptSection')).toEqual([
      expect.objectContaining({
        recordId: 'a',
        move: { before: 'first', after: 'after “d”' },
        fields: [],
      }),
    ]);
    const inserted = {
      manuscriptSection: [
        section('new', 0),
        section('a', 1),
        section('b', 2),
        section('c', 3),
        section('d', 4),
      ],
    };
    expect(
      changesOf(before, inserted, 'manuscriptSection').map(
        ({ recordId }) => recordId,
      ),
    ).toEqual(['new']);
  });

  it('names the new place of a section moved to the supplement', () => {
    const before = { manuscriptSection: [section('a', 0), section('b', 1)] };
    const after = {
      manuscriptSection: [section('a', 0), section('b', 0, 'SUPPLEMENT')],
    };
    const [change] = changesOf(before, after, 'manuscriptSection');
    expect(change.move).toBeUndefined();
    expect(change.fields).toEqual([
      expect.objectContaining({
        label: 'Placement',
        before: 'Main text',
        after: 'Supplement',
      }),
    ]);
  });

  it('reports a new image, caption and table cells', () => {
    const paper = buildPaper();
    const later = patch(paper, 'figure', 'figure-1', {
      imageUrl: `data:image/png;base64,${btoa('something else')}`,
      caption: 'Map of the sites',
      tableData: '| Site | PM |\n| --- | --- |\n| Addis | 14 |\n| Delhi | 90 |',
    });
    const earlier = patch(paper, 'figure', 'figure-1', {
      tableData: '| Site | PM |\n| --- | --- |\n| Addis | 12 |',
    });
    const [change] = changesOf(earlier, later, 'figure');
    expect(change.before?.imageUrl).toBe(PNG_DATA_URL);
    expect(change.fields).toEqual([
      expect.objectContaining({ kind: 'TEXT', field: 'caption' }),
      expect.objectContaining({
        label: 'Table',
        details: ['1 cell changed, 1 row added', 'Addis, PM: 12 → 14'],
      }),
      expect.objectContaining({
        field: 'imageUrl',
        details: ['Replaced by another image (PNG, 1 KB)'],
      }),
    ]);
  });

  it('notices a chart that changed only through the shared style', () => {
    const base = patch(buildPaper(), 'figure', 'figure-1', {
      imageUrl: '',
      diagramSource: JSON.stringify(chart({ publication: { fontSizePt: 8 } })),
    });
    const withStyle = (figureStyle: Record<string, unknown>) =>
      patch(base, 'manuscript', 'manuscript-1', {
        exportStyleOverrides: JSON.stringify({
          figureStyle: JSON.stringify(figureStyle),
        }),
      });
    const before = withStyle({ widthMm: 83, fontSizePt: 7 });
    const after = withStyle({ widthMm: 120, fontSizePt: 9 });

    // The figure states its own text size, so only the width reaches it.
    expect(changesOf(before, after, 'figure')).toEqual([
      expect.objectContaining({
        recordId: 'figure-1',
        fields: [
          {
            kind: 'NOTE',
            field: 'sharedChartStyle',
            label: 'Shared chart style, set in the paper details',
            details: ['Printed width (mm): 83 → 120'],
          },
        ],
      }),
    ]);
    expect(changesOf(before, after, 'manuscript')[0].fields).toEqual([
      expect.objectContaining({
        details: [
          'Shared chart style · Printed width (mm): 83 → 120',
          'Shared chart style · Text size (pt): 7 → 9',
        ],
      }),
    ]);
    expect(comparePapers(base, after).chartStyles).toEqual({
      before: null,
      after: { widthMm: 120, fontSizePt: 9 },
    });
    expect(changesOf(base, before, 'figure')).toHaveLength(1);
  });

  it('leaves a figure with its own picture out of a shared style change', () => {
    const paper = patch(buildPaper(), 'figure', 'figure-1', {
      diagramSource: JSON.stringify(chart()),
    });
    const after = patch(paper, 'manuscript', 'manuscript-1', {
      exportStyleOverrides: JSON.stringify({ figureStyle: '{"widthMm":83}' }),
    });
    expect(changesOf(paper, after, 'figure')).toEqual([]);
  });

  it('reports references without repeating what the CSL entry repeats', () => {
    const paper = patch(buildPaper(), 'reference', 'reference-1', {
      year: 2017,
      cslJson: '{"title":"On dust","issued":2017,"language":"en"}',
    });
    const later = patch(paper, 'reference', 'reference-1', {
      year: 2018,
      cslJson: '{"title":"On dust","issued":2018,"language":"fr"}',
    });
    const [change] = changesOf(paper, later, 'reference');
    expect(change.title).toBe('[@li2017] On dust');
    expect(change.fields).toEqual([
      expect.objectContaining({ field: 'year', before: '2017', after: '2018' }),
      expect.objectContaining({
        label: 'Other citation data',
        details: ['language: en → fr'],
      }),
    ]);
  });

  it('names the journal chosen and changes to its format', () => {
    const paper = buildPaper();
    const other = {
      ...patch(paper, 'manuscript', 'manuscript-1', {
        targetJournalId: 'journal-2',
      }),
      journalTemplate: [{ id: 'journal-2', name: 'Copernicus' }],
    } as PaperRecords;
    const { groups } = comparePapers(paper, other);
    expect(groups).toHaveLength(1);
    expect(groups[0].changes[0].fields).toEqual([
      expect.objectContaining({
        label: 'Target journal',
        before: 'AMT',
        after: 'Copernicus',
      }),
    ]);

    const restyled = patch(paper, 'journalTemplate', 'journal-1', {
      citationStyleId: 'apa',
    });
    expect(changesOf(paper, restyled, 'journalTemplate')).toHaveLength(1);
  });
});

describe('describeChartChanges', () => {
  const describeChanges = (after: Record<string, unknown>) =>
    describeChartChanges(JSON.stringify(chart()), JSON.stringify(after));

  it('counts changed, added and removed points', () => {
    const [addis, delhi] = chart().series;
    expect(
      describeChanges(
        chart({
          series: [
            {
              ...addis,
              points: [
                [1, 2],
                [2, 9],
                [3, 4],
                [4, 4],
              ],
            },
            delhi,
          ],
        }),
      ),
    ).toEqual(['Series “Addis Ababa”: 1 of 3 points changed, 1 added']);
    expect(
      describeChanges(
        chart({
          series: [
            {
              ...addis,
              points: [
                [2, 3],
                [3, 4],
              ],
            },
            delhi,
          ],
        }),
      ),
    ).toEqual(['Series “Addis Ababa”: 1 point removed']);
  });

  it('tells a renamed series from a new one', () => {
    const [addis, delhi] = chart().series;
    expect(
      describeChanges(
        chart({
          series: [
            { ...addis, name: 'Addis', color: 'blue' },
            {
              name: 'Pasadena',
              points: [
                [1, 1],
                [2, 2],
              ],
            },
          ],
        }),
      ),
    ).toEqual([
      'Series “Addis Ababa” renamed to “Addis”',
      'Series “Addis”, Colour: red → blue',
      'Series “Pasadena” added (2 points)',
      `Series “${delhi.name}” removed (1 point)`,
    ]);
  });

  it('reports settings and the kind of chart', () => {
    expect(
      describeChanges(
        chart({
          options: { title: 'Absorption at 880 nm', view: 'line' },
          publication: { widthMm: 83, aspect: { mode: 'equal' } },
        }),
      ),
    ).toEqual([
      'Title: Absorption → Absorption at 880 nm',
      'Chart type: scatter → line',
      'Printed width (mm): not set → 83',
      'Shape: not set → equal',
    ]);
    expect(
      describeChanges({ kind: 'histogram', bins: [{ from: 0, to: 1 }] })?.[0],
    ).toBe('Chart type: XY chart → Histogram');
  });

  it('counts points in stacked panels and ignores other text', () => {
    const panels = (y: number) =>
      JSON.stringify({
        kind: 'panels',
        panels: [
          { label: 'BC', series: [{ name: 'Addis', points: [{ x: 1, y }] }] },
        ],
      });
    expect(describeChartChanges(panels(1), panels(2))).toEqual([
      'Series “BC, Addis”: 1 of 1 point changed',
    ]);
    expect(describeChartChanges('flowchart TD', panels(1))).toBeNull();
  });

  it('handles a series of 100,000 points', () => {
    const points = Array.from({ length: 100_000 }, (_, x) => [x, x % 7]);
    const changed = points.map((point, x) => (x === 50_000 ? [x, -1] : point));
    const source = (data: number[][]) =>
      JSON.stringify(chart({ series: [{ name: 'Long', points: data }] }));
    expect(describeChartChanges(source(points), source(changed))).toEqual([
      'Series “Long”: 1 of 100000 points changed',
    ]);
  });

  it('says what changed in the numbers, groups, links and data', () => {
    const number = (result: number) =>
      JSON.stringify([
        {
          name: 'slope',
          source: {
            kind: 'DATASET',
            datasetId: 'dataset-1',
            statistic: 'MEAN',
            column: 'b',
          },
          format: { rounding: 'DECIMALS', digits: 1 },
          result,
        },
      ]);
    const link = (input: string) =>
      JSON.stringify([
        {
          panel: 0,
          series: 0,
          seriesName: 'North',
          datasetId: 'dataset-1',
          x: 'a',
          y: 'b',
          filters: [],
          input,
          drawn: input,
        },
      ]);
    const paper = (isLater: boolean) => {
      const records = buildPaper();
      Object.assign(records.manuscript[0], {
        namedValues: number(isLater ? 2.5 : 1.5),
        optionalGroups: JSON.stringify([
          { key: 'sulfate', name: 'Sulfate', isOn: !isLater },
        ]),
      });
      records.figure[0].dataLinks = link(isLater ? 'new' : 'old');
      records.dataset = [
        {
          id: 'dataset-1',
          name: 'Filters',
          dataTable: isLater ? 'a,b\n1,3\n2,2' : 'a,b\n1,1\n2,2',
        },
      ];
      return records;
    };
    const details = comparePapers(paper(false), paper(true)).groups.flatMap(
      ({ changes }) =>
        changes.flatMap(({ fields }) =>
          fields.flatMap((field) =>
            field.kind === 'NOTE' ? field.details : [],
          ),
        ),
    );
    expect(details).toEqual([
      'slope: 1.5 → 2.5',
      'Sulfate: on → off',
      '“North” drawn from newer data',
      '1 cell changed',
      '1, b: 1 → 3',
    ]);
  });
});
