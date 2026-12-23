import {
  type FigureLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

import {
  MANUSCRIPT_TEXT_FIELDS,
  MANUSCRIPT_TEXT_PLACES,
  type ManuscriptTexts,
  readManuscriptText,
} from '@/local-db/research/paper-text/manuscriptTextFields';

import { figureKeyOf } from './chartSeries';
import { type NamedValue } from './namedValueTypes';
import { namesInArithmetic, parseArithmetic } from './valueArithmetic';

// Where a number is used, and how its name follows when it is changed.

// The texts of each record that can hold a number.
export const VALUE_TEXT_FIELDS = {
  manuscript: MANUSCRIPT_TEXT_FIELDS,
  manuscriptSection: ['content'],
  figure: ['caption', 'tableData', 'altText'],
  // The reviewer's own words are left alone.
  reviewerComment: ['replyText', 'changeText'],
} as const;

const TOKEN_RE = /\{\{[ \t]*([A-Za-z]\w*)[ \t]*\}\}/g;

export const valueNamesIn = (text: string | null | undefined): Set<string> =>
  new Set([...(text ?? '').matchAll(TOKEN_RE)].map(([, name]) => name));

const formulaNames = ({ source }: NamedValue): string[] => {
  if (source.kind !== 'FORMULA') return [];
  try {
    return namesInArithmetic(parseArithmetic(source.expression));
  } catch {
    return [];
  }
};

type PaperTexts = {
  manuscript: ManuscriptTexts;
  sections: SectionLike[];
  figures: FigureLike[];
  values: NamedValue[];
};

// Each number to the places that use it, in words.
export const listValueUses = ({
  manuscript,
  sections,
  figures,
  values,
}: PaperTexts): Map<string, string[]> => {
  const uses = new Map<string, Set<string>>();
  const add = (names: Iterable<string>, place: string) => {
    for (const name of names) {
      uses.set(name, (uses.get(name) ?? new Set()).add(place));
    }
  };
  for (const field of MANUSCRIPT_TEXT_FIELDS) {
    add(
      valueNamesIn(readManuscriptText(field, manuscript[field])),
      MANUSCRIPT_TEXT_PLACES[field],
    );
  }
  for (const section of sections) {
    add(
      valueNamesIn(section.content),
      section.name ?? section.sectionType ?? 'a section',
    );
  }
  for (const figure of figures) {
    for (const field of VALUE_TEXT_FIELDS.figure) {
      add(valueNamesIn(figure[field]), `#${figureKeyOf(figure)}`);
    }
  }
  for (const value of values) {
    add(formulaNames(value), `the number ${value.name}`);
  }
  return new Map([...uses].map(([name, places]) => [name, [...places]]));
};

export const renameValueInText = (
  text: string,
  oldName: string,
  newName: string,
): string =>
  text.replace(TOKEN_RE, (token, name: string) =>
    name === oldName ? `{{${newName}}}` : token,
  );

export const renameValueInFormula = (
  value: NamedValue,
  oldName: string,
  newName: string,
): NamedValue =>
  value.source.kind === 'FORMULA'
    ? {
        ...value,
        source: {
          kind: 'FORMULA',
          expression: value.source.expression.replace(/[A-Za-z]\w*/g, (word) =>
            word === oldName ? newName : word,
          ),
        },
      }
    : value;
