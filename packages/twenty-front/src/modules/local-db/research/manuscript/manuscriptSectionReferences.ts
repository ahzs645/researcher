import { isNonEmptyString } from '@sniptt/guards';

import { journalPackageOf } from '@/local-db/research/submission/journalPackage';

import {
  createHeadingNumberer,
  nestSectionHeadings,
  sectionNumberingFor,
} from './manuscriptHeadingNumbers';
import { isAtSentenceStart } from './manuscriptSentenceStart';
import { type JournalStyle, type SectionLike } from './manuscriptTypes';

// `[#sec:key]` prints the number a section has now: “Sect. 3.2”, or “Section
// 3.2” where a sentence starts. The key is the section's own reference key,
// or the title of a section or of a heading typed inside one. A title that
// occurs twice is written with the section it is in: `[#sec:methods/sites]`.

export const SECTION_REFERENCE_PREFIX = 'sec:';

const SECTION_REFERENCE = /\[#sec:([^\]\s]+)\]/gi;
const LEADING_NUMBER = /^(S?\d+(?:\.\d+)*)[.:)]?\s+/i;

export type SectionReferenceTarget = {
  // The key to write into the text.
  key: string;
  heading: string;
  sectionId: string;
  // Absent for headings the journal does not number.
  number?: string;
  // Set for a heading typed inside a section.
  isInsideSection: boolean;
  // The section keeps this key when its title changes.
  hasOwnKey: boolean;
};

export type SectionReferences = {
  targets: SectionReferenceTarget[];
  resolve: (key: string) => SectionReferenceTarget | undefined;
  label: (target: SectionReferenceTarget, isSentenceStart: boolean) => string;
};

export const sectionKeyFromHeading = (heading: string): string =>
  heading
    .replace(LEADING_NUMBER, '')
    .replace(/[*_`$\\]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

export const buildSectionReferences = (
  // In the order they print, as manuscriptSectionsForExport gives them.
  sections: SectionLike[],
  style: JournalStyle,
  headingLevelOf: (section: SectionLike, heading: string) => number,
): SectionReferences => {
  const numberer = createHeadingNumberer(style);
  const targets: SectionReferenceTarget[] = [];
  const keyed = new Map<string, SectionReferenceTarget | null>();
  // A key two places answer to answers for neither.
  const register = (key: string, target: SectionReferenceTarget) => {
    const known = keyed.get(key);
    keyed.set(key, known === undefined || known === target ? target : null);
  };
  const numberOf = (printed: string): string | undefined =>
    style.sectionNumbering === true
      ? LEADING_NUMBER.exec(printed)?.[1]
      : undefined;

  const ownKeys = new Set(
    sections.flatMap(({ refKey }) =>
      isNonEmptyString(refKey) ? [refKey.toLowerCase()] : [],
    ),
  );
  for (const section of sections) {
    const heading = isNonEmptyString(section.name)
      ? section.name
      : (section.sectionType ?? 'Section');
    const level = headingLevelOf(section, heading);
    const titleKey = sectionKeyFromHeading(heading);
    const target: SectionReferenceTarget = {
      key: isNonEmptyString(section.refKey) ? section.refKey : titleKey,
      heading: heading.replace(LEADING_NUMBER, ''),
      sectionId: section.id,
      number: numberOf(
        numberer.heading(heading, level, sectionNumberingFor(section, heading)),
      ),
      isInsideSection: false,
      hasOwnKey: isNonEmptyString(section.refKey),
    };
    targets.push(target);
    if (isNonEmptyString(section.refKey)) {
      register(section.refKey.toLowerCase(), target);
    }
    if (!ownKeys.has(titleKey)) register(titleKey, target);

    const typed = nestSectionHeadings(section.content ?? '', level).split('\n');
    const printed = numberer.headingsIn(typed.join('\n')).split('\n');
    let isCode = false;
    typed.forEach((line, index) => {
      if (/^[ \t]{0,3}(?:`{3,}|~{3,})/.test(line)) isCode = !isCode;
      if (isCode || !/^#{1,6}\s+\S/.test(line)) return;
      const title = line.replace(/^#+\s+/, '').trim();
      const number = numberOf(printed[index].replace(/^#+\s+/, ''));
      const inner: SectionReferenceTarget = {
        key: sectionKeyFromHeading(title),
        heading: title.replace(LEADING_NUMBER, ''),
        sectionId: section.id,
        ...(number === undefined ? {} : { number }),
        isInsideSection: true,
        hasOwnKey: false,
      };
      targets.push(inner);
      if (!ownKeys.has(inner.key)) register(inner.key, inner);
      register(`${target.key.toLowerCase()}/${inner.key}`, inner);
      register(`${titleKey}/${inner.key}`, inner);
    });
  }
  // Offer the longer form wherever the short one is ambiguous.
  for (const target of targets) {
    if (keyed.get(target.key.toLowerCase()) === target) continue;
    const longer = [...keyed].find(
      ([key, known]) => known === target && key.includes('/'),
    );
    if (longer !== undefined) target.key = longer[0];
  }

  const form = journalPackageOf(style)?.sectionReference ?? {
    inText: 'Section {n}',
    atSentenceStart: 'Section {n}',
  };
  return {
    targets,
    resolve: (key) => keyed.get(key.toLowerCase()) ?? undefined,
    label: ({ heading, number }, isSentenceStart) => {
      if (number !== undefined) {
        return (isSentenceStart ? form.atSentenceStart : form.inText).replace(
          '{n}',
          number,
        );
      }
      return /^appendix\s+[A-Z0-9]+/i.exec(heading)?.[0] ?? `“${heading}”`;
    },
  };
};

export const resolveSectionReferences = (
  markdown: string,
  references: SectionReferences,
): { text: string; unresolvedKeys: string[] } => {
  const unresolved = new Set<string>();
  const text = markdown.replace(
    SECTION_REFERENCE,
    (token, key: string, offset: number) => {
      const target = references.resolve(key);
      if (target === undefined) {
        unresolved.add(`${SECTION_REFERENCE_PREFIX}${key}`);
        return token;
      }
      return references.label(
        target,
        isAtSentenceStart(markdown.slice(0, offset)),
      );
    },
  );
  return { text, unresolvedKeys: [...unresolved] };
};
