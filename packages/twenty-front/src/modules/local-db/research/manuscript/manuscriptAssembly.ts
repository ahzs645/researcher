import { isNonEmptyString } from '@sniptt/guards';
import { isDefined } from 'twenty-shared/utils';

import { type LinkedDataset } from '@/local-db/research/linked-data/namedValues';
import { type PaperTextReport } from '@/local-db/research/paper-text/paperTextTypes';
import { resolvePaperText } from '@/local-db/research/paper-text/resolvePaperText';

import {
  buildCitationContext,
  bibliographyHtmlToMarkdown,
  formatBibliography,
  renderCitationsInText,
  renderCitationsInTextWithLabels,
  type FormattedBibliographyEntry,
} from './manuscriptCitations';
import { referenceToCslItem } from './manuscriptCiteproc';
import {
  initialCitationProvenance,
  type ManuscriptCitationProvenance,
} from './manuscriptCitationProvenance';
import {
  extractCitationKeys,
  resolveCrossReferences,
} from './manuscriptCrossReference';
import {
  splitAssetPlacementMarkers,
  stripAssetPlacementMarkers,
} from './manuscriptAssetPlacement';
import {
  nestSectionHeadings,
  sectionNumberingFor,
  type HeadingNumbering,
} from './manuscriptHeadingNumbers';
import { figureHasImage, figureToMarkdown } from './manuscriptImages';
import { stripManuscriptNotes } from './manuscriptNotes';
import {
  buildSectionReferences,
  resolveSectionReferences,
} from './manuscriptSectionReferences';
import {
  buildAssetLookup,
  numberAssets,
  resolveAssetKey,
} from './manuscriptNumbering';
import {
  type FigureLike,
  type JournalStyle,
  type NumberedFigure,
  type ReferenceLike,
  type SectionLike,
} from './manuscriptTypes';

// The keystone: assemble a manuscript's records into a single Pandoc-ready
// bundle — numbered figures, resolved cross-references, formatted citations, a
// main body and a separate supplement, plus a CSL-JSON bibliography and a set of
// warnings. Every exporter (Markdown now; BlockNote-DOCX, Pandoc, Typst later)
// consumes this one shape, so the export engine is a swap, not a rewrite.

const PLACEMENT_ORDER: Record<string, number> = {
  FRONT_MATTER: 0,
  MAIN: 1,
  BACK_MATTER: 2,
  SUPPLEMENT: 3,
};

export const slugifyTitle = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60) || 'manuscript';

export const countWords = (markdown: string): number => {
  const text = stripAssetPlacementMarkers(stripManuscriptNotes(markdown))
    .replace(/<\/?su[bp]>/gi, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ') // images
    .replace(/\[[#@][^\]]*\]/g, ' ') // cross-refs / citations
    .replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g, ' ') // math
    .replace(/[#*_>`~-]/g, ' ')
    .trim();
  return text.length === 0 ? 0 : text.split(/\s+/).length;
};

export const referenceKeyOf = (reference: ReferenceLike): string =>
  isNonEmptyString(reference.citationKey?.trim())
    ? (reference.citationKey as string).trim()
    : reference.id;

const compareSections = (a: SectionLike, b: SectionLike): number => {
  const placementDelta =
    (PLACEMENT_ORDER[a.placement ?? 'MAIN'] ?? 1) -
    (PLACEMENT_ORDER[b.placement ?? 'MAIN'] ?? 1);
  if (placementDelta !== 0) return placementDelta;
  const orderDelta = (a.orderIndex ?? 0) - (b.orderIndex ?? 0);
  if (orderDelta !== 0) return orderDelta;
  return (a.name ?? '').localeCompare(b.name ?? '');
};

export const manuscriptSectionsForExport = (
  input: Pick<BuildBundleInput, 'references' | 'sections'>,
): SectionLike[] =>
  [...input.sections]
    .filter(
      (section) =>
        section.includeInExport !== false &&
        section.sectionType !== 'TITLE_PAGE' &&
        !(section.sectionType === 'REFERENCES' && input.references.length > 0),
    )
    .map((section) =>
      isNonEmptyString(section.content)
        ? { ...section, content: stripManuscriptNotes(section.content) }
        : section,
    )
    .sort(compareSections);

export const sectionHeadingLevel = (
  section: SectionLike,
  heading: string,
): 2 | 3 | 4 => {
  if (
    section.sectionType === 'ABSTRACT' ||
    section.sectionType === 'KEYWORDS'
  ) {
    return 3;
  }
  // The depth the author gave the section in the composer outline is the
  // authority — the manuscript title is the h1, so a top-level section is h2.
  // Without it every section exported flat, which is why a subsection was
  // indistinguishable from the section above it.
  const outlineLevel = section.level;
  if (isDefined(outlineLevel) && outlineLevel >= 2) {
    return Math.round(outlineLevel) >= 3 ? 4 : 3;
  }
  const numericPrefix = /^(\d+(?:\.\d+)+)\b/.exec(heading)?.[1];
  return numericPrefix !== undefined && numericPrefix.split('.').length >= 3
    ? 3
    : 2;
};

export type ManuscriptMeta = {
  id: string;
  name?: string | null;
  targetVenue?: string | null;
  doi?: string | null;
  authorLine?: string | null;
  affiliations?: string | null;
  titlePageExtraLines?: string[] | null;
  correspondingAuthor?: string | null;
  supplementTitle?: string | null;
  supplementAuthorLine?: string | null;
  supplementAffiliations?: string | null;
  // The paper's numbers and its optional groups, as JSON.
  namedValues?: string | null;
  optionalGroups?: string | null;
};

export type BuildBundleInput = {
  manuscript: ManuscriptMeta;
  sections: SectionLike[];
  figures: FigureLike[];
  references: ReferenceLike[];
  style: JournalStyle;
  authors?: string;
  // The datasets behind the paper's numbers and charts, once they are read.
  datasets?: readonly LinkedDataset[];
  // Set on an input whose text is the printed one already.
  paperText?: PaperTextReport;
  // And the stored text behind it, for whoever has to write to the paper.
  storedInput?: BuildBundleInput;
};

export type ManuscriptBundle = {
  // How the printed text was made. See resolvePaperText.
  paperText: PaperTextReport;
  citationProvenance: ManuscriptCitationProvenance;
  metadata: {
    title: string;
    authors: string;
    abstract: string;
    keywords: string[];
    affiliations: string;
    titlePageExtraLines: string[];
    correspondingAuthor: string;
    supplementTitle: string;
    supplementAuthors: string;
    supplementAffiliations: string;
    journal: string;
    citationStyleId: string;
    citationMode: string;
  };
  style: JournalStyle;
  mainMarkdown: string;
  supplementMarkdown: string;
  fullMarkdown: string;
  cslJson: Record<string, unknown>[];
  bibliography: FormattedBibliographyEntry[];
  citedKeys: string[];
  // The references in the printed list, in order.
  printedReferenceKeys: string[];
  // References no text, caption or table cites, printed or not.
  uncitedReferenceKeys: string[];
  numberedFigures: NumberedFigure[];
  // A neutral, render-target-agnostic document model. The Markdown exporter and
  // the BlockNote/DOCX exporter both consume this, so figures become real
  // images and tables become real tables in DOCX (not just Markdown text).
  nodes: ManuscriptDocNode[];
  warnings: string[];
  stats: {
    wordCount: number;
    sectionCount: number;
    figureCount: number;
    referenceCount: number;
    supplementSectionCount: number;
    supplementFigureCount: number;
  };
  sourceInput: BuildBundleInput;
};

export type ManuscriptCitationFormatting = {
  bibliography: FormattedBibliographyEntry[];
  labelsByCluster: ReadonlyMap<string, string>;
};

export type ManuscriptBundleOptions = {
  // Keep each rendered citation paired with the keys it came from, so an
  // exporter can link "[3]" to the reference it names. Off by default: the
  // markers are invisible control characters that only the HTML exporter reads.
  citationAnchors?: boolean;
};

// One unit of the neutral document model.
export type ManuscriptDocNode =
  | {
      kind: 'heading';
      level: 1 | 2 | 3 | 4 | 5 | 6;
      text: string;
      // How the section counts when the journal numbers its sections.
      numbering?: HeadingNumbering;
    }
  | { kind: 'prose'; markdown: string }
  | { kind: 'figure'; figure: NumberedFigure }
  | { kind: 'table'; figure: NumberedFigure }
  | { kind: 'equation'; figure: NumberedFigure }
  | { kind: 'bibliography'; entries: FormattedBibliographyEntry[] };

const figureNode = (figure: NumberedFigure): ManuscriptDocNode => {
  if (figure.assetKind === 'TABLE') return { kind: 'table', figure };
  if (figure.assetKind === 'EQUATION') return { kind: 'equation', figure };
  return { kind: 'figure', figure };
};

const renderSectionBody = (
  section: SectionLike,
  numbered: NumberedFigure[],
  referencesByKey: ReadonlyMap<string, ReferenceLike>,
  warnings: string[],
  withAnchors: boolean,
  isSwitchedOff: (key: string) => boolean,
): { heading: string; resolved: string; citationKeys: string[] } => {
  const content = section.content ?? '';
  const { text, unresolvedKeys } = resolveCrossReferences(
    content,
    numbered,
    withAnchors,
  );
  for (const key of unresolvedKeys) {
    if (isSwitchedOff(key)) continue;
    warnings.push(
      `Section "${section.name ?? section.sectionType}" references unknown asset [#${key}]`,
    );
  }
  const citationKeys = extractCitationKeys(content, referencesByKey);
  const heading = isNonEmptyString(section.name)
    ? section.name
    : (section.sectionType ?? 'Section');
  return { heading, resolved: text, citationKeys };
};

// The reference records behind the printed list, in its order.
export const printedReferences = (
  bundle: Pick<ManuscriptBundle, 'printedReferenceKeys' | 'sourceInput'>,
): ReferenceLike[] => {
  const byKey = new Map(
    bundle.sourceInput.references.map((reference) => [
      referenceKeyOf(reference),
      reference,
    ]),
  );
  return bundle.printedReferenceKeys.flatMap((key) => byKey.get(key) ?? []);
};

export const buildManuscriptBundle = (
  storedInput: BuildBundleInput,
  citationFormatting?: ManuscriptCitationFormatting,
  options: ManuscriptBundleOptions = {},
): ManuscriptBundle => {
  // Everything below works on the printed text: numbers filled in, passages of
  // a group that is off left out.
  const input = resolvePaperText(storedInput);
  const { manuscript, style, paperText } = input;
  const warnings = paperText.problems.map(({ message }) => message);
  // Reported by the resolver, which knows why they are not there.
  const switchedOffKeys = (objectName: string) =>
    new Set(
      paperText.switchedOffParts
        .filter((part) => part.objectName === objectName)
        .map(({ key }) => key.toLowerCase()),
    );
  const offFigureKeys = switchedOffKeys('figure');
  const offReferenceKeys = switchedOffKeys('reference');
  const isSwitchedOff = (key: string) =>
    offFigureKeys.has(key.toLowerCase()) ||
    offFigureKeys.has(key.toLowerCase().replace(/^[a-z]+:/, ''));
  const withAnchors = options.citationAnchors === true;

  // The metadata already renders title-page fields, and a generated
  // bibliography replaces an imported source References section.
  const exportedSections = manuscriptSectionsForExport(input);
  const sectionReferences = buildSectionReferences(
    exportedSections,
    style,
    sectionHeadingLevel,
  );
  // First, so that what they print is ordinary text to everything below.
  const withSectionReferences = (value: string, where: string): string => {
    const { text, unresolvedKeys } = resolveSectionReferences(
      value,
      sectionReferences,
    );
    for (const key of unresolvedKeys) {
      if (paperText.switchedOffReferences.includes(key.toLowerCase())) continue;
      warnings.push(`${where} references unknown section [#${key}]`);
    }
    return text;
  };
  const sections = exportedSections.map((section) =>
    isNonEmptyString(section.content)
      ? {
          ...section,
          content: withSectionReferences(
            section.content,
            `Section "${section.name ?? section.sectionType}"`,
          ),
        }
      : section,
  );

  const numbered = numberAssets(
    input.figures.map((figure) => ({
      ...figure,
      ...(isNonEmptyString(figure.caption)
        ? {
            caption: withSectionReferences(
              stripManuscriptNotes(figure.caption),
              `The caption of "${figure.name ?? figure.refKey}"`,
            ),
          }
        : {}),
      ...(isNonEmptyString(figure.tableData)
        ? {
            tableData: withSectionReferences(
              stripManuscriptNotes(figure.tableData),
              `The table "${figure.name ?? figure.refKey}"`,
            ),
          }
        : {}),
    })),
    style,
    sections,
  );
  // Cross-refs inside captions and table grids resolve like in-text ones, and
  // their citation keys count toward the bibliography — otherwise a citation
  // that lives only in a caption never reaches the reference list.
  const numberedResolvedText = numbered.map((figure) => {
    const resolvedFigure = { ...figure };
    for (const field of ['caption', 'tableData'] as const) {
      const value = figure[field];
      if (!isNonEmptyString(value)) continue;
      const { text, unresolvedKeys } = resolveCrossReferences(
        value,
        numbered,
        withAnchors,
      );
      for (const key of unresolvedKeys) {
        if (isSwitchedOff(key)) continue;
        warnings.push(
          `${figure.label} ${field === 'caption' ? 'caption' : 'table'} references unknown asset [#${key}]`,
        );
      }
      if (text !== value) resolvedFigure[field] = text;
    }
    return resolvedFigure;
  });
  // From the resolved copies: a figure placed by a marker otherwise printed
  // the `[#fig-1]` in its caption as typed.
  const assetLookup = buildAssetLookup(numberedResolvedText);
  const figuresBySection = new Map<string, NumberedFigure[]>();
  const unanchoredMain: NumberedFigure[] = [];
  const supplementFigures: NumberedFigure[] = [];
  for (const figure of numberedResolvedText) {
    if (isNonEmptyString(figure.sectionId)) {
      const list = figuresBySection.get(figure.sectionId) ?? [];
      list.push(figure);
      figuresBySection.set(figure.sectionId, list);
    } else if (figure.placement === 'SUPPLEMENT') {
      supplementFigures.push(figure);
    } else {
      unanchoredMain.push(figure);
    }
    if (figure.assetKind === 'EQUATION') {
      if (!isNonEmptyString(figure.equationLatex)) {
        warnings.push(`${figure.label} has no equation body yet`);
      }
    } else if (!figureHasImage(figure) && figure.assetKind !== 'TABLE') {
      warnings.push(`${figure.label} has no image yet`);
    }
  }

  const referencesByKey = new Map<string, ReferenceLike>();
  for (const reference of input.references) {
    referencesByKey.set(referenceKeyOf(reference), reference);
  }

  // First pass: resolve cross-refs and collect citation keys in document order.
  const rendered = sections.map((section) =>
    renderSectionBody(
      section,
      numbered,
      referencesByKey,
      warnings,
      withAnchors,
      isSwitchedOff,
    ),
  );
  const citedKeys: string[] = [];
  const seenKeys = new Set<string>();
  for (const part of rendered) {
    for (const key of part.citationKeys) {
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        citedKeys.push(key);
      }
    }
  }
  // Citations that live only inside a caption or a table grid still count —
  // otherwise they would be dropped from the bibliography entirely.
  for (const figure of numberedResolvedText) {
    for (const key of [
      ...extractCitationKeys(figure.caption ?? '', referencesByKey),
      ...extractCitationKeys(figure.tableData ?? '', referencesByKey),
    ]) {
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        citedKeys.push(key);
      }
    }
  }

  // Journals list only what the text cites. An imported draft whose citations
  // are still typed by hand cites nothing yet, though, and would lose its
  // whole reference list, so there everything prints until one is linked.
  const uncitedReferenceKeys = [...referencesByKey.keys()].filter(
    (key) => !seenKeys.has(key),
  );
  const hasLinkedCitation = citedKeys.some((key) => referencesByKey.has(key));
  const bibliographyKeys =
    style.includeUncitedReferences === true || !hasLinkedCitation
      ? [...citedKeys, ...uncitedReferenceKeys]
      : [...citedKeys];

  const { context, orderedKeys, missingKeys } = buildCitationContext(
    bibliographyKeys,
    referencesByKey,
    style.citationMode,
  );
  for (const key of missingKeys) {
    if (offReferenceKeys.has(key.toLowerCase())) continue;
    warnings.push(`Citation [@${key}] has no matching reference`);
  }

  // Second pass: render citations and assemble per-placement blocks + nodes.
  const mainBlocks: string[] = [];
  const supplementBlocks: string[] = [];
  const mainNodes: ManuscriptDocNode[] = [];
  const supplementNodes: ManuscriptDocNode[] = [];
  const placedFigureIds = new Set<string>();
  let mainWords = 0;

  const renderCitationText =
    citationFormatting === undefined
      ? (text: string) => renderCitationsInText(text, context, withAnchors)
      : (text: string) =>
          renderCitationsInTextWithLabels(
            text,
            citationFormatting.labelsByCluster,
            context,
            withAnchors,
          );
  const renderFigureText = (figure: NumberedFigure): NumberedFigure => ({
    ...figure,
    ...(isNonEmptyString(figure.caption)
      ? { caption: renderCitationText(figure.caption) }
      : {}),
    ...(isNonEmptyString(figure.tableData)
      ? { tableData: renderCitationText(figure.tableData) }
      : {}),
  });

  sections.forEach((section, index) => {
    const part = rendered[index];
    const withCitations = renderCitationText(part.resolved);
    const anchored = figuresBySection.get(section.id) ?? [];

    const isSupplement = section.placement === 'SUPPLEMENT';
    const target = isSupplement ? supplementBlocks : mainBlocks;
    const nodeTarget = isSupplement ? supplementNodes : mainNodes;
    const headingLevel = sectionHeadingLevel(section, part.heading);
    target.push(`## ${part.heading}`);
    nodeTarget.push({
      kind: 'heading',
      level: headingLevel,
      text: part.heading,
      numbering: sectionNumberingFor(section, part.heading),
    });

    for (const segment of splitAssetPlacementMarkers(
      nestSectionHeadings(withCitations, headingLevel),
    )) {
      if (segment.kind === 'prose') {
        target.push(segment.markdown);
        nodeTarget.push({ kind: 'prose', markdown: segment.markdown });
        continue;
      }
      const figure = resolveAssetKey(segment.refKey, assetLookup);
      if (figure === undefined) {
        warnings.push(
          `Section "${part.heading}" has an unknown asset placement [[asset:${segment.refKey}]]`,
        );
        continue;
      }
      if (placedFigureIds.has(figure.id)) {
        warnings.push(
          `${figure.label} has more than one placement marker; only the first is used`,
        );
        continue;
      }
      placedFigureIds.add(figure.id);
      target.push(figureToMarkdown(renderFigureText(figure)));
      nodeTarget.push(figureNode(renderFigureText(figure)));
    }

    // A section assignment remains a convenient coarse anchor. An explicit
    // placement marker takes precedence; otherwise the asset follows the
    // section prose as before.
    for (const figure of anchored) {
      if (placedFigureIds.has(figure.id)) continue;
      placedFigureIds.add(figure.id);
      target.push(figureToMarkdown(renderFigureText(figure)));
      nodeTarget.push(figureNode(renderFigureText(figure)));
    }

    // Word-limit checks.
    const words = countWords(section.content ?? '');
    if (!isSupplement) mainWords += words;
    if (
      isDefined(section.wordLimit) &&
      section.wordLimit > 0 &&
      words > section.wordLimit
    ) {
      warnings.push(
        `Section "${part.heading}" is ${words} words (limit ${section.wordLimit})`,
      );
    }
  });

  for (const figure of unanchoredMain) {
    if (placedFigureIds.has(figure.id)) continue;
    mainBlocks.push(figureToMarkdown(renderFigureText(figure)));
    mainNodes.push(figureNode(renderFigureText(figure)));
  }
  for (const figure of supplementFigures) {
    if (placedFigureIds.has(figure.id)) continue;
    supplementBlocks.push(figureToMarkdown(renderFigureText(figure)));
    supplementNodes.push(figureNode(renderFigureText(figure)));
  }

  // Bibliography.
  const bibliography =
    citationFormatting?.bibliography ??
    formatBibliography(context, orderedKeys);
  if (bibliography.length > 0) {
    const bibBlock = [
      '## References',
      '',
      // Citeproc entries carry CSL markup (italics); fallback entries are
      // already plain markdown.
      ...bibliography.map((entry) =>
        entry.html !== undefined
          ? bibliographyHtmlToMarkdown(entry.html)
          : entry.text,
      ),
    ].join('\n');
    mainBlocks.push(bibBlock);
    mainNodes.push({
      kind: 'heading',
      level: 2,
      text: 'References',
      numbering: 'NONE',
    });
    mainNodes.push({ kind: 'bibliography', entries: bibliography });
  }

  const nodes: ManuscriptDocNode[] = [...mainNodes];
  if (supplementNodes.length > 0) {
    nodes.push({ kind: 'heading', level: 1, text: 'Supplementary Material' });
    nodes.push(...supplementNodes);
  }

  const abstractSection = sections.find(
    (section) => section.sectionType === 'ABSTRACT',
  );
  const abstract = (abstractSection?.content ?? '').trim();
  const keywordsSection = sections.find(
    (section) => section.sectionType === 'KEYWORDS',
  );
  const keywords = (keywordsSection?.content ?? '')
    .replace(/^keywords?\s*:\s*/i, '')
    .split(/[;,\n]/)
    .map((keyword) => keyword.trim())
    .filter((keyword) => keyword.length > 0);
  if (
    isDefined(style.abstractWordLimit) &&
    style.abstractWordLimit > 0 &&
    countWords(abstract) > style.abstractWordLimit
  ) {
    warnings.push(
      `Abstract is ${countWords(abstract)} words (limit ${style.abstractWordLimit})`,
    );
  }

  const mainMarkdown = mainBlocks.join('\n\n');
  const supplementMarkdown =
    supplementBlocks.length > 0
      ? ['# Supplementary Material', '', supplementBlocks.join('\n\n')].join(
          '\n',
        )
      : '';
  const fullMarkdown = [mainMarkdown, supplementMarkdown]
    .filter((part) => part.length > 0)
    .join('\n\n');

  return {
    paperText,
    citationProvenance: initialCitationProvenance(style.citationStyleId),
    metadata: {
      title: manuscript.name ?? 'Untitled manuscript',
      authors: input.authors ?? manuscript.authorLine ?? '',
      abstract,
      keywords,
      affiliations: manuscript.affiliations ?? '',
      titlePageExtraLines: manuscript.titlePageExtraLines ?? [],
      correspondingAuthor: manuscript.correspondingAuthor ?? '',
      supplementTitle: manuscript.supplementTitle?.trim() || '',
      supplementAuthors: manuscript.supplementAuthorLine?.trim() || '',
      supplementAffiliations: manuscript.supplementAffiliations?.trim() || '',
      journal: style.name ?? manuscript.targetVenue ?? '',
      citationStyleId: style.citationStyleId ?? '',
      citationMode: style.citationMode ?? 'NUMERIC',
    },
    style: { ...style },
    mainMarkdown,
    supplementMarkdown,
    fullMarkdown,
    cslJson: input.references.map(referenceToCslItem),
    bibliography,
    citedKeys,
    printedReferenceKeys: orderedKeys,
    uncitedReferenceKeys,
    numberedFigures: numbered,
    nodes,
    warnings,
    stats: {
      wordCount: mainWords,
      sectionCount: sections.filter((s) => s.placement !== 'SUPPLEMENT').length,
      figureCount: numbered.filter((f) => f.placement !== 'SUPPLEMENT').length,
      referenceCount: input.references.length,
      supplementSectionCount: sections.filter(
        (s) => s.placement === 'SUPPLEMENT',
      ).length,
      supplementFigureCount: supplementFigures.length,
    },
    sourceInput: input,
  };
};
