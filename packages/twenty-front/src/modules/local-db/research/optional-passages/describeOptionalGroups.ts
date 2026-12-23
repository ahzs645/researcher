import { figureKeyOf } from '@/local-db/research/linked-data/chartSeries';
import { countWords } from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  type FigureLike,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import {
  MANUSCRIPT_TEXT_FIELDS,
  MANUSCRIPT_TEXT_PLACES,
  type ManuscriptTexts,
  readManuscriptText,
} from '@/local-db/research/paper-text/manuscriptTextFields';
import {
  type PaperTextInput,
  resolvePaperText,
} from '@/local-db/research/paper-text/resolvePaperText';
import { type PaperTextProblem } from '@/local-db/research/paper-text/paperTextTypes';

import {
  type OptionalGroup,
  parseOptionalGroups,
  serializeOptionalGroups,
} from './optionalGroups';
import { readOptionalPassages } from './optionalPassages';

// What each group switches, and what switching one does to the printed paper.

export type OptionalPart = {
  kind: 'PASSAGE' | 'SECTION' | 'FIGURE' | 'REFERENCE';
  id: string;
  name: string;
  // Where a passage stands.
  place?: string;
  words?: string;
  replacement?: string;
};

type PaperParts = {
  manuscript: ManuscriptTexts & { id?: string };
  sections: SectionLike[];
  figures: FigureLike[];
  references: ReferenceLike[];
};

const referenceKeyOf = ({ citationKey, id }: ReferenceLike): string =>
  citationKey?.trim() || id;

const passagesIn = (
  text: string | null | undefined,
  recordId: string,
  place: string,
): [string, OptionalPart][] =>
  text?.includes('[[option:') === true
    ? readOptionalPassages(text).passages.map((passage) => [
        passage.group,
        {
          kind: 'PASSAGE',
          id: `${recordId}/${passage.group}/${passage.passage}/${passage.start}`,
          name: passage.passage,
          place,
          words: passage.words,
          replacement: passage.replacement,
        },
      ])
    : [];

// By group key. A key no group has is listed too, so nothing is lost from view.
export const listOptionalParts = ({
  manuscript,
  sections,
  figures,
  references,
}: PaperParts): Map<string, OptionalPart[]> => {
  const parts = new Map<string, OptionalPart[]>();
  const add = (group: string | null | undefined, part: OptionalPart) => {
    const key = group?.trim();
    if (!key) return;
    parts.set(key, [...(parts.get(key) ?? []), part]);
  };
  for (const field of MANUSCRIPT_TEXT_FIELDS) {
    for (const [group, part] of passagesIn(
      readManuscriptText(field, manuscript[field]),
      `${manuscript.id ?? 'manuscript'}/${field}`,
      MANUSCRIPT_TEXT_PLACES[field],
    )) {
      add(group, part);
    }
  }
  for (const section of sections) {
    const name = section.name ?? section.sectionType ?? 'Untitled section';
    add(section.optionalGroup, { kind: 'SECTION', id: section.id, name });
    for (const [group, part] of passagesIn(section.content, section.id, name)) {
      add(group, part);
    }
  }
  for (const figure of figures) {
    const name = figure.name?.trim() || figureKeyOf(figure);
    add(figure.optionalGroup, { kind: 'FIGURE', id: figure.id, name });
    for (const text of [figure.caption, figure.tableData, figure.altText]) {
      for (const [group, part] of passagesIn(
        text,
        figure.id,
        `#${figureKeyOf(figure)}`,
      )) {
        add(group, part);
      }
    }
  }
  for (const reference of references) {
    add(reference.optionalGroup, {
      kind: 'REFERENCE',
      id: reference.id,
      name: `@${referenceKeyOf(reference)}`,
    });
  }
  return parts;
};

export type GroupSwitchPreview = {
  wordsBefore: number;
  wordsAfter: number;
  // Sections whose printed words change, with both texts.
  sections: { id: string; name: string; before: string; after: string }[];
  // Whole parts that come or go.
  comes: string[];
  goes: string[];
  // Problems there would be that are not there now.
  problems: PaperTextProblem[];
};

const partNames = ({ sections, figures, references }: PaperParts) => [
  ...sections.map(
    (section) => `Section “${section.name ?? section.sectionType ?? ''}”`,
  ),
  ...figures.map((figure) => `#${figureKeyOf(figure)}`),
  ...references.map((reference) => `@${referenceKeyOf(reference)}`),
];

export const withGroupSwitched = (
  stored: string | null | undefined,
  key: string,
  isOn: boolean,
): string =>
  serializeOptionalGroups(
    parseOptionalGroups(stored).map((group) =>
      group.key === key ? { ...group, isOn } : group,
    ),
  );

export const previewGroupSwitch = (
  paper: PaperTextInput,
  group: OptionalGroup,
): GroupSwitchPreview => {
  const before = resolvePaperText({ ...paper });
  const after = resolvePaperText({
    ...paper,
    manuscript: {
      ...paper.manuscript,
      optionalGroups: withGroupSwitched(
        paper.manuscript.optionalGroups,
        group.key,
        !group.isOn,
      ),
    },
  });
  const [namesBefore, namesAfter] = [before, after].map(partNames);
  const printed = ({ sections }: PaperParts) =>
    sections.filter(({ includeInExport }) => includeInExport !== false);
  const wordsOf = (parts: PaperParts) =>
    printed(parts).reduce(
      (total, { content }) => total + countWords(content ?? ''),
      0,
    );
  const known = new Set(
    before.paperText.problems.map(({ message }) => message),
  );
  return {
    wordsBefore: wordsOf(before),
    wordsAfter: wordsOf(after),
    sections: printed(before).flatMap((section) => {
      const other = after.sections.find(({ id }) => id === section.id);
      return other === undefined || other.content === section.content
        ? []
        : [
            {
              id: section.id,
              name: section.name ?? section.sectionType ?? 'Section',
              before: section.content ?? '',
              after: other.content ?? '',
            },
          ];
    }),
    comes: namesAfter.filter((name) => !namesBefore.includes(name)),
    goes: namesBefore.filter((name) => !namesAfter.includes(name)),
    problems: after.paperText.problems.filter(
      ({ message }) => !known.has(message),
    ),
  };
};
