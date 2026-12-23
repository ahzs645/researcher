/** @jest-environment node */
import { readWordReview } from 'document-kit/word-review';

import { reviewOf, sendPaper } from './wordReviewFixture';

describe('the sent copy of a Word file', () => {
  it('knows which source every printed paragraph came from', async () => {
    const { sentCopy } = await sendPaper();
    expect(
      sentCopy.paragraphs.map(({ text, source }) => [
        text.slice(0, 24),
        source?.key.replace('manuscriptSection/', ''),
        source?.kind,
      ]),
    ).toMatchInlineSnapshot(`
[
  [
    "Metals in made-up snow",
    "manuscript/paper/name",
    "TITLE",
  ],
  [
    "Moss, A.",
    undefined,
    undefined,
  ],
  [
    "1 Introduction",
    "intro/name",
    "SECTION_HEADING",
  ],
  [
    "Snow holds metals from t",
    "intro/content",
    "PARAGRAPH",
  ],
  [
    "The mean was 3.2 mg in T",
    "intro/content",
    "PARAGRAPH",
  ],
  [
    "the first site",
    "intro/content",
    "LIST_ITEM",
  ],
  [
    "the second site",
    "intro/content",
    "LIST_ITEM",
  ],
  [
    "2 Methods",
    "methods/name",
    "SECTION_HEADING",
  ],
  [
    "We used ￼ here for every",
    "methods/content",
    "PARAGRAPH",
  ],
  [
    "Figure 1. Map of the sit",
    "figure/map-id/caption",
    "CAPTION",
  ],
  [
    "Samples stayed cold. The",
    "methods/content",
    "PARAGRAPH",
  ],
  [
    "Table 1. Zinc by site.",
    "figure/zinc-id/caption",
    "CAPTION",
  ],
  [
    "Site",
    "figure/zinc-id/tableData",
    "CELL",
  ],
  [
    "Zinc",
    "figure/zinc-id/tableData",
    "CELL",
  ],
  [
    "North",
    "figure/zinc-id/tableData",
    "CELL",
  ],
  [
    "3",
    "figure/zinc-id/tableData",
    "CELL",
  ],
  [
    "South",
    "figure/zinc-id/tableData",
    "CELL",
  ],
  [
    "4",
    "figure/zinc-id/tableData",
    "CELL",
  ],
  [
    "References",
    undefined,
    undefined,
  ],
  [
    "Lee, J. (2019). City sno",
    undefined,
    undefined,
  ],
]
`);
  });

  it('ties each live part to the words it was printed as', async () => {
    const { sentCopy } = await sendPaper();
    expect(
      sentCopy.paragraphs.flatMap(({ text, source }) =>
        (source?.spans ?? [])
          .filter(({ kind }) => kind !== 'TEXT')
          .map(({ kind, printedStart, printedEnd, sourceStart, sourceEnd }) => [
            kind,
            text.slice(printedStart, printedEnd),
            sentCopy.sources[source?.key ?? ''].slice(sourceStart, sourceEnd),
          ]),
      ),
    ).toMatchInlineSnapshot(`
[
  [
    "LABEL",
    "1 ",
    "",
  ],
  [
    "CITATION",
    "(Lee, 2019)",
    "[@lee2019]",
  ],
  [
    "VALUE",
    "3.2",
    "{{mean_zinc}}",
  ],
  [
    "CROSS_REFERENCE",
    "Table 1",
    "[#zinc]",
  ],
  [
    "CROSS_REFERENCE",
    "Figure 1",
    "[#map]",
  ],
  [
    "LABEL",
    "2 ",
    "",
  ],
  [
    "EQUATION",
    "￼",
    "$x^2$",
  ],
  [
    "LABEL",
    "Figure 1. ",
    "",
  ],
  [
    "LABEL",
    "Table 1. ",
    "",
  ],
]
`);
  });

  it('marks the file without changing a word of it', async () => {
    const { file, sentCopy } = await sendPaper();
    const review = readWordReview(file);
    expect(review.properties).toMatchObject({
      ResearcherSentCopy: sentCopy.id,
      ResearcherSavePoint: 'point-1',
    });
    expect(
      review.paragraphs.every(({ marks }, index) =>
        marks.some(({ name }) => name === sentCopy.paragraphs[index].mark),
      ),
    ).toBe(true);
  });

  it('finds nothing in a file nobody changed', async () => {
    const sent = await sendPaper();
    expect(reviewOf(sent, sent.file)).toEqual([]);
  });
});
