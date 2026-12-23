import { datasetOf } from '@/local-db/research/linked-data/__tests__/linkedChartFixture';
import { type PaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import { createPaperTextPrinter } from '@/local-db/research/manuscript/printPaperReferences';
import {
  describeNumbersOfVersions,
  paperVersionBundles,
} from '@/local-db/research/revisions/paperVersion';
import { buildReplyDocument } from '@/local-db/research/revisions/replyDocument';
import { COPERNICUS_STYLE } from '@/local-db/research/submission/__tests__/submissionFixture';

jest.mock('@react-pdf/renderer', () => ({ Text: 'TEXT', View: 'VIEW' }));

const paperWith = ({
  table,
  result,
  isOn = false,
}: {
  // The dataset kept with the version, if it was.
  table?: string;
  result?: number;
  isOn?: boolean;
}): PaperRecords =>
  ({
    manuscript: [
      {
        id: 'paper',
        name: 'On {{n_filters}} filters',
        namedValues: JSON.stringify([
          {
            name: 'n_filters',
            source: {
              kind: 'DATASET',
              datasetId: 'dataset-1',
              statistic: 'COUNT',
            },
            result,
          },
          { name: 'unused', source: { kind: 'FORMULA', expression: 'gone' } },
        ]),
        optionalGroups: JSON.stringify([
          { key: 'aside', name: 'Set aside', isOn },
        ]),
      },
    ],
    manuscriptSection: [
      {
        id: 'results',
        name: 'Results',
        content:
          'We used {{n_filters}} filters.[[option:aside/a]][[with]] Hidden words.[[/option]]',
        orderIndex: 0,
      },
    ],
    figure: [],
    reference: [],
    ...(table === undefined ? {} : { dataset: [datasetOf(table)] }),
  }) as unknown as PaperRecords;

const print = async (records: PaperRecords) =>
  (await paperVersionBundles(records, COPERNICUS_STYLE)).whole;

const SENT = paperWith({ table: 'v\n1\n2\n3', result: 3 });
const NOW = paperWith({ table: 'v\n1\n2\n3\n4', result: 4, isOn: true });

describe('an earlier version', () => {
  it('prints its own numbers and groups beside those of today', async () => {
    const [before, after] = [await print(SENT), await print(NOW)];
    expect(before.fullMarkdown).toContain('We used 3 filters.');
    expect(before.fullMarkdown).not.toContain('Hidden words');
    expect(before.metadata.title).toBe('On 3 filters');
    expect(after.fullMarkdown).toContain('We used 4 filters. Hidden words.');
    expect(describeNumbersOfVersions(before, after)).toEqual([]);
  });

  it('says when its data were not kept', async () => {
    const before = await print(paperWith({ result: 3 }));
    expect(before.fullMarkdown).toContain('We used 3 filters.');
    expect(describeNumbersOfVersions(before, await print(NOW))).toEqual([
      expect.stringMatching(
        /“n_filters” is 3 in the earlier version.*cannot be confirmed/,
      ),
    ]);
  });

  it('says when it holds no number, and does not take the one of today', async () => {
    const before = await print(paperWith({}));
    expect(before.fullMarkdown).toContain('We used [no value: n_filters]');
    expect(describeNumbersOfVersions(before, await print(NOW))).toEqual([
      expect.stringMatching(
        /^The earlier version holds no number for “n_filters”/,
      ),
    ]);
  });
});

describe('the reply', () => {
  const reply = async (records: PaperRecords, replyText: string) => {
    return buildReplyDocument({
      title: 'On {{n_filters}} filters',
      comments: [
        {
          id: 'one',
          commentText: 'Is {{n_filters}} what you mean?',
          replyText,
          changeText: 'It says {{ n_filters }} now.',
          status: 'DONE',
        },
      ],
      pages: [],
      print: createPaperTextPrinter(await print(records)),
    });
  };
  const TEXT =
    'Yes, {{n_filters}}.[[option:aside/b]][[with]] Hidden.[[/option]]';

  it('prints as the revised paper does, and the review as it came', async () => {
    const { title, reviewers, draftNotice } = await reply(SENT, TEXT);
    expect(title).toBe('Reply to the reviewers of “On 3 filters”');
    expect(reviewers[0].entries[0]).toMatchObject({
      comment: 'Is {{n_filters}} what you mean?',
      reply: 'Yes, 3.',
      change: 'It says 3 now.',
    });
    expect(draftNotice).toBeNull();
    expect((await reply(NOW, TEXT)).reviewers[0].entries[0].reply).toBe(
      'Yes, 4. Hidden.',
    );
  });

  it('prints the references, and is a draft while one leads nowhere', async () => {
    const found = await reply(SENT, 'As in [#sec:results].');
    expect(found.reviewers[0].entries[0].reply).toBe('As in Sect. 1.');
    expect(found.draftNotice).toBeNull();
    expect((await reply(SENT, 'See [#fig:lost].')).draftNotice).toMatch(
      /DRAFT/,
    );
  });

  it('is a draft while it has a number without a value', async () => {
    expect((await reply(SENT, 'See {{lost}}.')).draftNotice).toMatch(/DRAFT/);
  });
});
