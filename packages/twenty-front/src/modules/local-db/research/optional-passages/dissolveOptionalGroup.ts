import { type PlannedRecordChange } from '@/local-db/research/linked-data/recordChanges';
import {
  type FigureLike,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

import {
  changeManuscriptText,
  MANUSCRIPT_TEXT_FIELDS,
  type ManuscriptTexts,
} from '@/local-db/research/paper-text/manuscriptTextFields';
import { type ReviewerComment } from '@/local-db/research/revisions/reviewerComments';
import { REVIEWER_COMMENT_OBJECT_NAME } from '@/local-db/research/submission/submissionObjectSpecs';

import { parseOptionalGroups, serializeOptionalGroups } from './optionalGroups';
import { readOptionalPassages } from './optionalPassages';

// Once it is decided that a group stays: its passages become plain text, its
// sections, figures and references belong to the paper, and the group goes.

// The words that stood in while the group was off are left behind. Where the
// passage itself was never written they are all there is, so they stay.
export const keepGroupPassages = (text: string, group: string): string => {
  let next = text;
  for (;;) {
    // Read again each time: a passage can stand inside another.
    const passage = readOptionalPassages(next).passages.find(
      (candidate) => candidate.group === group,
    );
    if (passage === undefined) return next;
    next = `${next.slice(0, passage.start)}${passage.words ?? passage.replacement}${next.slice(passage.end)}`;
  }
};

type StoredPaper = {
  manuscript: ManuscriptTexts & {
    id: string;
    optionalGroups?: string | null;
  };
  sections: SectionLike[];
  figures: FigureLike[];
  references: ReferenceLike[];
  replies: Pick<ReviewerComment, 'id' | 'replyText' | 'changeText'>[];
};

const planRecord = (
  objectName: string,
  record: { id: string; optionalGroup?: string | null },
  texts: Record<string, string | null | undefined>,
  group: string,
): PlannedRecordChange[] => {
  const expected: Record<string, unknown> = {};
  const values: Record<string, unknown> = {};
  if (record.optionalGroup?.trim() === group) {
    expected.optionalGroup = record.optionalGroup;
    values.optionalGroup = '';
  }
  for (const [field, text] of Object.entries(texts)) {
    if (typeof text !== 'string') continue;
    const next = keepGroupPassages(text, group);
    if (next === text) continue;
    expected[field] = text;
    values[field] = next;
  }
  return Object.keys(values).length === 0
    ? []
    : [{ objectName, id: record.id, expected, values }];
};

export const planDissolveGroup = (
  { manuscript, sections, figures, references, replies }: StoredPaper,
  group: string,
): PlannedRecordChange[] => [
  ...sections.flatMap((section) =>
    planRecord(
      'manuscriptSection',
      section,
      { content: section.content },
      group,
    ),
  ),
  ...figures.flatMap((figure) =>
    planRecord(
      'figure',
      figure,
      {
        caption: figure.caption,
        tableData: figure.tableData,
        altText: figure.altText,
      },
      group,
    ),
  ),
  ...references.flatMap((reference) =>
    planRecord('reference', reference, {}, group),
  ),
  ...replies.flatMap(({ id, replyText, changeText }) =>
    planRecord(
      REVIEWER_COMMENT_OBJECT_NAME,
      { id },
      { replyText, changeText },
      group,
    ),
  ),
  {
    objectName: 'manuscript',
    id: manuscript.id,
    expected: {
      optionalGroups: manuscript.optionalGroups,
      ...Object.fromEntries(
        MANUSCRIPT_TEXT_FIELDS.map((field) => [field, manuscript[field]]),
      ),
    },
    values: {
      ...Object.fromEntries(
        MANUSCRIPT_TEXT_FIELDS.flatMap((field) => {
          const text = manuscript[field];
          if (typeof text !== 'string') return [];
          const next = changeManuscriptText(field, text, (words) =>
            keepGroupPassages(words, group),
          );
          return next === text ? [] : [[field, next]];
        }),
      ),
      optionalGroups: serializeOptionalGroups(
        parseOptionalGroups(manuscript.optionalGroups).filter(
          ({ key }) => key !== group,
        ),
      ),
    },
  },
];
