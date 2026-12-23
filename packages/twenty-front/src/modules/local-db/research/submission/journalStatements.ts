import { isNonEmptyString } from '@sniptt/guards';

import { type SectionLike } from '@/local-db/research/manuscript/manuscriptTypes';

import { type PackageStatement } from './journalPackageDefinition';
import { printedSectionText } from './printedSectionText';
import { findPlaceholders } from './submissionPlaceholders';

// The closing statements of a paper in the order and under the headings its
// journal prints. Authors keep them as sections of their own or together under
// one heading such as “Declarations”; both work.

export type StatementState = {
  statement: PackageStatement;
  // The section that holds it, if there is one.
  sectionId?: string;
  // The heading the author wrote.
  heading?: string;
  text: string;
  placeholders: string[];
  // The heading of the section that stands for this one.
  coveredBy?: string;
};

const normalizeHeading = (heading: string): string =>
  heading
    .replace(/[*_`]/g, '')
    .replace(/^S?\d+(?:\.\d+)*[.):]?\s+/i, '')
    .replace(/[.:\s]+$/, '')
    .trim();

const matchesHeading = (
  statement: PackageStatement,
  heading: string,
): boolean => {
  const normalized = normalizeHeading(heading);
  return (
    normalized.toLowerCase() === statement.heading.toLowerCase() ||
    (statement.aliases ?? []).some((alias) =>
      new RegExp(`^(?:${alias})$`, 'i').test(normalized),
    )
  );
};

// The heading decides; the section's type only where the heading says nothing.
export const statementForSection = (
  section: Pick<SectionLike, 'name' | 'sectionType' | 'placement'>,
  statements: PackageStatement[],
): PackageStatement | undefined => {
  if (section.placement === 'SUPPLEMENT') return undefined;
  const byHeading = statements.find((statement) =>
    matchesHeading(statement, section.name ?? ''),
  );
  if (byHeading !== undefined) return byHeading;
  return isNonEmptyString(section.sectionType)
    ? statements.find(
        (statement) => statement.sectionType === section.sectionType,
      )
    : undefined;
};

const APPENDIX = /^appendi(?:x|ces)\b/i;

// Only a heading over statements that have moved out from under it.
const isEmptyWrapper = (section: SectionLike): boolean =>
  /^(?:statements and )?declarations?$|^statements$/i.test(
    (section.name ?? '').trim(),
  ) && printedSectionText(section).trim().length === 0;

const isAppendix = (section: SectionLike): boolean =>
  section.sectionType === 'APPENDIX' || APPENDIX.test(section.name ?? '');

// Statement headings typed inside a section leave it as sections of their own.
const splitTypedStatements = (
  section: SectionLike,
  statements: PackageStatement[],
): SectionLike[] => {
  if (
    section.placement === 'SUPPLEMENT' ||
    section.placement === 'FRONT_MATTER' ||
    isAppendix(section) ||
    statementForSection(section, statements) !== undefined
  ) {
    return [section];
  }
  const kept: string[] = [];
  const found: { heading: string; depth: number; lines: string[] }[] = [];
  let current: (typeof found)[number] | undefined;
  let isCode = false;
  for (const line of printedSectionText(section).split('\n')) {
    if (/^[ \t]{0,3}(?:`{3,}|~{3,})/.test(line)) isCode = !isCode;
    const match = isCode ? null : /^(#{1,6})\s+(\S.*)$/.exec(line);
    if (match !== null) {
      const [, hashes, heading] = match;
      if (statements.some((statement) => matchesHeading(statement, heading))) {
        current = { heading: heading.trim(), depth: hashes.length, lines: [] };
        found.push(current);
        continue;
      }
      if (current !== undefined && hashes.length <= current.depth) {
        current = undefined;
      }
    }
    (current?.lines ?? kept).push(line);
  }
  if (found.length === 0) return [section];
  const rest = kept.join('\n').trim();
  return [
    ...(rest.length > 0 ? [{ ...section, content: rest }] : []),
    ...found.map(
      ({ heading, lines }, index): SectionLike => ({
        // The first keeps the section's own id when nothing else does, so
        // that figures placed with the section still have a home.
        id:
          rest.length === 0 && index === 0
            ? section.id
            : `${section.id}:statement-${index + 1}`,
        name: heading,
        placement: 'BACK_MATTER',
        content: lines.join('\n').trim(),
        includeInExport: section.includeInExport,
      }),
    ),
  ];
};

const PLACEMENTS = ['FRONT_MATTER', 'MAIN', 'BACK_MATTER', 'SUPPLEMENT'];

const inPrintedOrder = (sections: SectionLike[]): SectionLike[] =>
  [...sections].sort(
    (first, second) =>
      PLACEMENTS.indexOf(first.placement ?? 'MAIN') -
        PLACEMENTS.indexOf(second.placement ?? 'MAIN') ||
      (first.orderIndex ?? 0) - (second.orderIndex ?? 0) ||
      (first.name ?? '').localeCompare(second.name ?? ''),
  );

const isPrinted = (section: SectionLike): boolean =>
  section.includeInExport !== false;

// The body, then the appendices, then the statements in the journal's order
// and under its headings. The supplement stays last.
export const arrangeJournalStatements = (
  sections: SectionLike[],
  statements: PackageStatement[],
  // The paper's own competing-interests text, for papers that keep it apart
  // from their sections.
  competingInterests?: string | null,
): SectionLike[] => {
  if (statements.length === 0) return sections;
  const body: SectionLike[] = [];
  const appendices: SectionLike[] = [];
  const supplement: SectionLike[] = [];
  const found = new Map<PackageStatement, SectionLike[]>();
  for (const section of inPrintedOrder(sections)
    .filter(isPrinted)
    .flatMap((candidate) => splitTypedStatements(candidate, statements))) {
    const statement = statementForSection(section, statements);
    if (section.placement === 'SUPPLEMENT') supplement.push(section);
    else if (statement !== undefined) {
      found.set(statement, [...(found.get(statement) ?? []), section]);
    } else if (isAppendix(section)) appendices.push(section);
    else if (!isEmptyWrapper(section)) body.push(section);
  }
  const conflicts = statements.find(
    ({ sectionType }) => sectionType === 'CONFLICTS',
  );
  if (
    conflicts !== undefined &&
    !found.has(conflicts) &&
    isNonEmptyString(competingInterests?.trim())
  ) {
    found.set(conflicts, [
      {
        id: 'statement-competing-interests',
        name: conflicts.heading,
        sectionType: conflicts.sectionType,
        content: competingInterests?.trim(),
      },
    ]);
  }
  const closing = statements.flatMap((statement) =>
    (found.get(statement) ?? []).map((section) => ({
      ...section,
      name: statement.heading,
      level: 1,
    })),
  );
  return [
    ...body,
    ...appendices.map((section) => ({ ...section, placement: 'BACK_MATTER' })),
    ...closing.map((section) => ({ ...section, placement: 'BACK_MATTER' })),
    ...supplement,
  ].map((section, orderIndex) => ({ ...section, orderIndex }));
};

// `sections` as `resolvePaperText` gives them, so that a statement that is
// switched off does not count as written.
export const journalStatementStates = (
  sections: SectionLike[],
  statements: PackageStatement[],
  competingInterests?: string | null,
): StatementState[] => {
  const printed = sections.filter(isPrinted);
  const arranged = arrangeJournalStatements(
    sections,
    statements,
    competingInterests,
  );
  const holderOf = (sectionId: string) =>
    printed.find(({ id }) => id === sectionId.replace(/:statement-\d+$/, ''));
  return statements.map((statement) => {
    const section = arranged.find(
      (candidate) =>
        candidate.placement === 'BACK_MATTER' &&
        candidate.name === statement.heading,
    );
    if (section !== undefined) {
      const text = printedSectionText(section).trim();
      return {
        statement,
        sectionId: holderOf(section.id)?.id,
        heading: holderOf(section.id)?.name ?? statement.heading,
        text,
        placeholders: findPlaceholders(text),
      };
    }
    const cover = statements.find(
      (candidate) =>
        (candidate.covers ?? []).includes(statement.heading) &&
        arranged.some(({ name }) => name === candidate.heading),
    );
    return {
      statement,
      text: '',
      placeholders: [],
      ...(cover === undefined ? {} : { coveredBy: cover.heading }),
    };
  });
};
