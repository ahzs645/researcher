import { isNonEmptyString } from '@sniptt/guards';

import { figureKeyOf } from '@/local-db/research/linked-data/chartSeries';
import { describeChartLinkProblems } from '@/local-db/research/linked-data/chartLinkState';
import {
  evaluateNamedValues,
  type LinkedDataset,
  type ValueState,
} from '@/local-db/research/linked-data/namedValues';
import { parseNamedValues } from '@/local-db/research/linked-data/namedValueStore';
import {
  namesInArithmetic,
  parseArithmetic,
} from '@/local-db/research/linked-data/valueArithmetic';
import { type NamedValue } from '@/local-db/research/linked-data/namedValueTypes';
import { extractCitationKeys } from '@/local-db/research/manuscript/manuscriptCrossReference';
import {
  buildSectionReferences,
  resolveSectionReferences,
  SECTION_REFERENCE_PREFIX,
} from '@/local-db/research/manuscript/manuscriptSectionReferences';
import {
  type FigureLike,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { parseOptionalGroups } from '@/local-db/research/optional-passages/optionalGroups';
import { applyOptionalPassages } from '@/local-db/research/optional-passages/optionalPassages';

import { type ManuscriptTexts } from './manuscriptTextFields';
import { fillNamedValues, missingValueText } from './fillNamedValues';
import {
  type PaperTextProblem,
  type PaperTextReport,
  type SwitchedOffPart,
} from './paperTextTypes';

// The printed text of a paper: its numbers filled in and the passages of its
// optional groups printed or left out. Everything that prints, counts, numbers
// or checks a paper starts from this, never from the stored text.

export type PaperTextManuscript = ManuscriptTexts & {
  namedValues?: string | null;
  optionalGroups?: string | null;
};

export type PaperTextInput = {
  manuscript: PaperTextManuscript;
  sections: SectionLike[];
  figures: FigureLike[];
  references: ReferenceLike[];
  // The datasets behind the paper's numbers. Without them nothing can be
  // called out of date, so leave this out only while they load.
  datasets?: readonly LinkedDataset[];
};

export type PaperTextContext = {
  values: NamedValue[];
  states: ReadonlyMap<string, ValueState>;
  isGroupOn: (group: string) => boolean;
  isKnownGroup: (group: string) => boolean;
  groupName: (group: string) => string;
};

// Works out the numbers and groups of a paper once, for any number of texts.
export const createPaperTextContext = ({
  manuscript,
  figures,
  datasets,
}: Pick<
  PaperTextInput,
  'manuscript' | 'figures' | 'datasets'
>): PaperTextContext => {
  const values = parseNamedValues(manuscript.namedValues);
  const groups = new Map(
    parseOptionalGroups(manuscript.optionalGroups).map((group) => [
      group.key,
      group,
    ]),
  );
  return {
    values,
    states: evaluateNamedValues({ values, figures, datasets }),
    isGroupOn: (key) => groups.get(key)?.isOn === true,
    isKnownGroup: (key) => groups.has(key),
    groupName: (key) => groups.get(key)?.name ?? key,
  };
};

// The same for a paper that was resolved already: its numbers are the ones it
// printed, not worked out again.
export const paperTextContextOf = (
  manuscript: PaperTextManuscript,
  { values }: Pick<PaperTextReport, 'values'>,
): PaperTextContext => ({
  ...createPaperTextContext({ manuscript, figures: [] }),
  states: values,
});

export type ResolvedText = {
  text: string;
  usedValueNames: string[];
  problems: PaperTextProblem[];
};

// The text of one section, caption or table as it prints. `place` names it in
// the problems, such as `Section "Results"`. Text without `{{name}}` and
// `[[option:…]]` comes back unchanged.
//
// This is the one to use for anything outside the bundle that needs the
// printed words, such as comparing two versions or matching a returned file.
export const resolveSectionText = (
  markdown: string,
  context: PaperTextContext,
  place = 'The text',
): ResolvedText => {
  const problems: PaperTextProblem[] = [];
  const applied = applyOptionalPassages(markdown, context.isGroupOn);
  for (const { group, passage, isOn, words } of applied.uses) {
    if (!context.isKnownGroup(group)) {
      problems.push({
        severity: 'ERROR',
        message: `${place} has a passage of the group “${group}”, which this paper does not have. It is left out`,
        target: 'optional',
      });
    } else if (isOn && words === undefined) {
      problems.push({
        severity: 'ERROR',
        message: `${place} marks the place of ${group}/${passage}, but its words are missing`,
        target: 'write',
      });
    }
  }
  if (applied.hasStrayMarks) {
    problems.push({
      severity: 'ERROR',
      message: `${place} has a mark of an optional passage without its other half`,
      target: 'write',
    });
  }
  for (const name of applied.unclosed) {
    problems.push({
      severity: 'ERROR',
      message: `${place} has the optional passage ${name} without an end`,
      target: 'write',
    });
  }

  const usedNames = new Set<string>();
  const text = fillNamedValues(applied.text, context.states, (name) =>
    usedNames.add(name),
  );
  for (const name of usedNames) {
    const state = context.states.get(name);
    if (state === undefined) {
      problems.push({
        severity: 'ERROR',
        message: `${place} uses {{${name}}}, but the paper has no number of that name. It prints as “${missingValueText(name)}”`,
        target: 'data',
      });
    } else if (state.status === 'MISSING') {
      problems.push({
        severity: 'ERROR',
        message: `${place} uses {{${name}}}, which has no value. ${state.reason} It prints as “${missingValueText(name)}”`,
        target: 'data',
      });
    } else if (state.status === 'STALE') {
      problems.push({
        severity: 'ERROR',
        message: `${place} prints ${state.text} for {{${name}}}, which is out of date. ${state.reason}`,
        target: 'data',
      });
    }
  }
  return { text, usedValueNames: [...usedNames], problems };
};

const ASSET_MARKER_RE = /\[\[asset:([^\]\s]+)\]\]/g;
const KIND_PREFIX_RE = /^(fig|figure|tab|table|scheme|box|eq|equation):/;

const keyForms = (key: string): string[] => {
  const normalized = key.trim().toLowerCase();
  return [normalized, normalized.replace(KIND_PREFIX_RE, '')];
};

// A section or heading the text points to, that is there only while a group is
// on. Its key is the same as when it prints.
const findOffSectionTargets = (
  stored: SectionLike[],
  printed: SectionLike[],
) => {
  const exported = (sections: SectionLike[]) =>
    sections.filter(({ includeInExport }) => includeInExport !== false);
  // Only the keys are asked for, which no journal format changes.
  const referencesOf = (sections: SectionLike[]) =>
    buildSectionReferences(exported(sections), {}, () => 1);
  const now = referencesOf(printed);
  const everything = referencesOf(
    stored.map((section) => ({
      ...section,
      content: applyOptionalPassages(section.content ?? '', () => true).text,
    })),
  );
  return {
    missingKeys: (text: string) =>
      resolveSectionReferences(text, now).unresolvedKeys,
    targetOf: (key: string) =>
      everything.resolve(key.slice(SECTION_REFERENCE_PREFIX.length)),
  };
};

const withSources = (names: Iterable<string>, values: NamedValue[]) => {
  const byName = new Map(values.map((value) => [value.name, value]));
  const all = new Set<string>();
  const add = (name: string) => {
    if (all.has(name)) return;
    all.add(name);
    const source = byName.get(name)?.source;
    if (source?.kind !== 'FORMULA') return;
    try {
      namesInArithmetic(parseArithmetic(source.expression)).forEach(add);
    } catch {
      // Reported where the number is used.
    }
  };
  for (const name of names) add(name);
  return [...all];
};

export type ResolvedPaperText<TInput> = TInput & {
  paperText: PaperTextReport;
  // The paper as it is stored, for whoever has to write to it.
  storedInput: TInput;
};

const isResolved = <TInput extends PaperTextInput>(
  input: TInput & { paperText?: PaperTextReport; storedInput?: TInput },
): input is ResolvedPaperText<TInput> =>
  input.paperText !== undefined && input.storedInput !== undefined;

// The whole paper as it prints. Parts of a group that is off are taken out, so
// numbering, citations and checks never see them. Resolving twice changes
// nothing: a bundle is built again from its own input when a style changes.
export const resolvePaperText = <TInput extends PaperTextInput>(
  input: TInput & { paperText?: PaperTextReport; storedInput?: TInput },
): ResolvedPaperText<TInput> => {
  if (isResolved(input)) return input;
  const context = createPaperTextContext(input);
  const problems: PaperTextProblem[] = [];
  const usedNames = new Set<string>();
  const switchedOffParts: SwitchedOffPart[] = [];

  const isPartOff = (
    objectName: SwitchedOffPart['objectName'],
    part: { id: string; name?: string | null; optionalGroup?: string | null },
    key: string,
  ): boolean => {
    const group = part.optionalGroup?.trim();
    if (!isNonEmptyString(group) || context.isGroupOn(group)) return false;
    const name = part.name?.trim() || 'Untitled';
    switchedOffParts.push({ objectName, id: part.id, name, key, group });
    if (!context.isKnownGroup(group)) {
      problems.push({
        severity: 'ERROR',
        message: `“${name}” belongs to the group “${group}”, which this paper does not have. It is left out`,
        target: 'optional',
      });
    }
    return true;
  };

  const resolve = (text: string, place: string): string => {
    const resolved = resolveSectionText(text, context, place);
    problems.push(...resolved.problems);
    resolved.usedValueNames.forEach((name) => usedNames.add(name));
    return resolved.text;
  };
  const resolveField = <TValue extends string | null | undefined>(
    text: TValue,
    place: string,
  ): TValue =>
    isNonEmptyString(text) ? (resolve(text, place) as TValue) : text;

  const offSections = new Map<string, string>();
  const sections = input.sections.flatMap((section) => {
    if (isPartOff('manuscriptSection', section, section.id)) {
      offSections.set(section.id, section.optionalGroup?.trim() ?? '');
      return [];
    }
    // Text that is not exported cannot hold up a package.
    if (section.includeInExport === false) return [section];
    return [
      {
        ...section,
        content: resolveField(
          section.content,
          `Section "${section.name ?? section.sectionType ?? 'Section'}"`,
        ),
      },
    ];
  });

  const placedKeys = new Set(
    sections.flatMap(({ content }) =>
      [...(content ?? '').matchAll(ASSET_MARKER_RE)].flatMap(([, key]) =>
        keyForms(key),
      ),
    ),
  );
  const isPlaced = (figure: FigureLike) =>
    placedKeys.has(figureKeyOf(figure).toLowerCase()) ||
    placedKeys.has(figure.id.toLowerCase());
  const offFigureKeys = new Map<string, string>();
  const figures = input.figures.flatMap((figure) => {
    // A figure that stands in a section goes with it, unless some other text
    // has a place for it.
    const sectionGroup = isPlaced(figure)
      ? undefined
      : offSections.get(figure.sectionId ?? '');
    const isOff =
      isPartOff('figure', figure, figureKeyOf(figure)) ||
      (sectionGroup !== undefined &&
        isPartOff(
          'figure',
          { ...figure, optionalGroup: sectionGroup },
          figureKeyOf(figure),
        ));
    if (isOff) {
      offFigureKeys.set(
        figureKeyOf(figure).toLowerCase(),
        switchedOffParts.at(-1)?.group ?? '',
      );
      return [];
    }
    const place = `Figure or table "${figure.name?.trim() || figureKeyOf(figure)}"`;
    return [
      {
        ...figure,
        caption: resolveField(figure.caption, place),
        tableData: resolveField(figure.tableData, place),
        altText: resolveField(figure.altText, place),
        equationLatex: isNonEmptyString(figure.equationLatex)
          ? resolve(`$$${figure.equationLatex}$$`, place).slice(2, -2)
          : figure.equationLatex,
      },
    ];
  });

  const offReferenceKeys = new Map<string, string>();
  const references = input.references.filter((reference) => {
    const key = reference.citationKey?.trim() || reference.id;
    if (!isPartOff('reference', reference, key)) return true;
    offReferenceKeys.set(key, reference.optionalGroup?.trim() ?? '');
    return false;
  });

  const groupOfFigure = (key: string): string | undefined =>
    keyForms(key)
      .map((form) => offFigureKeys.get(form))
      .find((group) => group !== undefined);
  // The place of a figure that is off is no reference to it.
  const withoutOffPlaces = (text: string): string =>
    text.replace(/\n*\[\[asset:([^\]\s]+)\]\]/g, (marker, key: string) =>
      groupOfFigure(key) === undefined ? marker : '',
    );
  const hasSectionReference = /\[#sec:/i.test(
    [
      ...sections.map(({ content }) => content),
      ...figures.flatMap(({ caption, tableData }) => [caption, tableData]),
    ].join('\n'),
  );
  const offSectionTargets = hasSectionReference
    ? findOffSectionTargets(input.sections, sections)
    : undefined;
  const switchedOffReferences = new Set<string>();
  const reportOffTargets = (text: string, place: string) => {
    for (const key of offSectionTargets?.missingKeys(text) ?? []) {
      const target = offSectionTargets?.targetOf(key);
      if (target === undefined) continue;
      switchedOffReferences.add(key.toLowerCase());
      const group = offSections.get(target.sectionId);
      problems.push({
        severity: 'ERROR',
        message: `${place} points to #${key}, which is switched off${group === undefined ? '' : ` with “${context.groupName(group)}”`}`,
        target: 'optional',
      });
    }
    for (const [, key] of text.matchAll(/\[#([^\]\s]+)\]/g)) {
      const group = groupOfFigure(key);
      if (group === undefined) continue;
      problems.push({
        severity: 'ERROR',
        message: `${place} points to #${key}, which is switched off with “${context.groupName(group)}”`,
        target: 'optional',
      });
    }
    if (offReferenceKeys.size === 0) return;
    for (const key of extractCitationKeys(text, offReferenceKeys)) {
      const group = offReferenceKeys.get(key);
      if (group === undefined) continue;
      problems.push({
        severity: 'ERROR',
        message: `${place} cites @${key}, which is switched off with “${context.groupName(group)}”`,
        target: 'optional',
      });
    }
  };
  const printedSections = sections.map((section) => {
    if (section.includeInExport === false || !section.content) return section;
    const content = withoutOffPlaces(section.content);
    reportOffTargets(
      content,
      `Section "${section.name ?? section.sectionType ?? 'Section'}"`,
    );
    return content === section.content ? section : { ...section, content };
  });
  for (const figure of figures) {
    problems.push(
      ...describeChartLinkProblems(figure, input.datasets).map(
        ({ severity, message }) => ({
          severity,
          message,
          target: 'data' as const,
        }),
      ),
    );
    reportOffTargets(
      `${figure.caption ?? ''}\n${figure.tableData ?? ''}`,
      `Figure or table "${figure.name?.trim() || figureKeyOf(figure)}"`,
    );
  }

  return {
    ...input,
    manuscript: {
      ...input.manuscript,
      name: resolveField(input.manuscript.name, 'The title'),
      supplementTitle: resolveField(
        input.manuscript.supplementTitle,
        'The supplement title',
      ),
    },
    sections: printedSections,
    figures,
    references,
    paperText: {
      values: context.states,
      usedValueNames: withSources(usedNames, context.values),
      problems: problems.filter(
        ({ message }, index) =>
          problems.findIndex((other) => other.message === message) === index,
      ),
      switchedOffGroups: parseOptionalGroups(input.manuscript.optionalGroups)
        .filter(({ isOn }) => !isOn)
        .map(({ key, name }) => ({ key, name })),
      switchedOffParts,
      switchedOffReferences: [...switchedOffReferences],
    },
    storedInput: input,
  };
};
