/** @jest-environment node */
import '@/local-db/research/history/__tests__/historyTestEnvironment';

import {
  applied,
  editFile,
  METHODS,
  reviewOf,
  sendPaper,
  type SentPaper,
} from '@/local-db/research/word-review/__tests__/wordReviewFixture';

const EQUATION =
  '<m:oMath><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:oMath>';

describe('a file saved by a program without equations', () => {
  let sent: SentPaper;
  beforeAll(async () => {
    sent = await sendPaper();
  });

  it('says once that they are missing, and keeps them', () => {
    const items = reviewOf(sent, editFile(sent.file, [[EQUATION, '']]));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: 'UNPLACED',
      detail: expect.stringContaining('equation'),
    });
  });

  it('still places an edit beside one', () => {
    const items = reviewOf(
      sent,
      editFile(sent.file, [
        [EQUATION, ''],
        [' here for every sample.', ' here for each sample.'],
      ]),
    );
    expect(applied(sent, items, 'manuscriptSection/methods/content')).toBe(
      METHODS.replace('for every sample', 'for each sample'),
    );
  });
});

it('takes a phrase typed over another as one change', async () => {
  const sent = await sendPaper();
  const items = reviewOf(
    sent,
    editFile(sent.file, [
      ['They were filtered twice.', 'We passed them through filters.'],
    ]),
  );
  expect(items.map(({ removed, added }) => [removed, added])).toEqual([
    ['They were filtered twice', 'We passed them through filters'],
  ]);
});
