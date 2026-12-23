import { isNonEmptyString } from '@sniptt/guards';
import { type Engine } from 'citeproc';

import airQualityAtmosphereAndHealthXml from './csl-styles/air-quality-atmosphere-and-health.csl?raw';
import americanChemicalSocietyXml from './csl-styles/american-chemical-society.csl?raw';
import americanMedicalAssociationXml from './csl-styles/american-medical-association.csl?raw';
import apaXml from './csl-styles/apa.csl?raw';
import archivesOfEnvironmentalContaminationAndToxicologyXml from './csl-styles/archives-of-environmental-contamination-and-toxicology.csl?raw';
import atmosphericEnvironmentXml from './csl-styles/atmospheric-environment.csl?raw';
import chicagoAuthorDateXml from './csl-styles/chicago-author-date.csl?raw';
import copernicusPublicationsXml from './csl-styles/copernicus-publications.csl?raw';
import elsevierHarvardXml from './csl-styles/elsevier-harvard.csl?raw';
import environmentalScienceAndPollutionResearchXml from './csl-styles/environmental-science-and-pollution-research.csl?raw';
import ieeeXml from './csl-styles/ieee.csl?raw';
import localeEnUsXml from './csl-styles/locales-en-US.xml?raw';
import multidisciplinaryDigitalPublishingInstituteXml from './csl-styles/multidisciplinary-digital-publishing-institute.csl?raw';
import natureXml from './csl-styles/nature.csl?raw';
import scienceXml from './csl-styles/science.csl?raw';
import springerBasicAuthorDateXml from './csl-styles/springer-basic-author-date.csl?raw';
import vancouverXml from './csl-styles/vancouver.csl?raw';
import {
  joinNarrativeAuthors,
  joinNarrativeNumber,
  toSuperscript,
} from './manuscriptCitations';
import {
  citationClusterItemKeys,
  isNarrativeCluster,
  toCitationClusterItems,
  type CitationClusterInput,
} from './manuscriptCitationTokens';
import { type ReferenceLike } from './manuscriptTypes';
import { decodeXmlEntities } from './manuscriptXmlEntities';

export type VendoredCslStyle = {
  id: string;
  title: string;
  xml: string;
};

const titleFromStyleXml = (xml: string): string => {
  const title = /<title>([\s\S]*?)<\/title>/i.exec(xml)?.[1]?.trim();
  return title === undefined ? 'Untitled CSL style' : decodeXmlEntities(title);
};

const vendoredStyle = (id: string, xml: string): VendoredCslStyle => ({
  id,
  title: titleFromStyleXml(xml),
  xml,
});

export const VENDORED_CSL_STYLES: VendoredCslStyle[] = [
  vendoredStyle('apa', apaXml),
  vendoredStyle('american-medical-association', americanMedicalAssociationXml),
  vendoredStyle('american-chemical-society', americanChemicalSocietyXml),
  vendoredStyle('chicago-author-date', chicagoAuthorDateXml),
  vendoredStyle('elsevier-harvard', elsevierHarvardXml),
  vendoredStyle('ieee', ieeeXml),
  vendoredStyle(
    'multidisciplinary-digital-publishing-institute',
    multidisciplinaryDigitalPublishingInstituteXml,
  ),
  vendoredStyle('nature', natureXml),
  vendoredStyle('science', scienceXml),
  vendoredStyle('springer-basic-author-date', springerBasicAuthorDateXml),
  // Dependent style — resolves to its vendored AMA parent at format time.
  vendoredStyle('vancouver', vancouverXml),
  vendoredStyle(
    'environmental-science-and-pollution-research',
    environmentalScienceAndPollutionResearchXml,
  ),
  vendoredStyle('atmospheric-environment', atmosphericEnvironmentXml),
  vendoredStyle('copernicus-publications', copernicusPublicationsXml),
  vendoredStyle(
    'air-quality-atmosphere-and-health',
    airQualityAtmosphereAndHealthXml,
  ),
  vendoredStyle(
    'archives-of-environmental-contamination-and-toxicology',
    archivesOfEnvironmentalContaminationAndToxicologyXml,
  ),
];

const stylesById = new Map(
  VENDORED_CSL_STYLES.map((style) => [style.id, style]),
);

export const isVendoredCslStyleId = (
  styleId: string | null | undefined,
): styleId is string =>
  isNonEmptyString(styleId) && stylesById.has(styleId.trim());

const independentParentId = (xml: string): string | null => {
  const link = /<link\b(?=[^>]*\brel=["']independent-parent["'])[^>]*>/i.exec(
    xml,
  )?.[0];
  const href =
    link === undefined ? undefined : /\bhref=["']([^"']+)["']/i.exec(link)?.[1];
  if (href === undefined) return null;
  const id = href.split('/').filter(Boolean).at(-1);
  return isNonEmptyString(id) ? id.replace(/\.csl$/i, '') : null;
};

export const resolveCslStyleXml = (
  styleId: string | null | undefined,
): string | null => {
  if (!isNonEmptyString(styleId)) return null;
  const style = stylesById.get(styleId.trim());
  if (style === undefined) return null;
  const parentId = independentParentId(style.xml);
  return parentId === null
    ? style.xml
    : (stylesById.get(parentId)?.xml ?? null);
};

const CSL_TYPE_BY_REFERENCE_TYPE: Record<string, string> = {
  ARTICLE_JOURNAL: 'article-journal',
  PAPER_CONFERENCE: 'paper-conference',
  BOOK: 'book',
  CHAPTER: 'chapter',
  THESIS: 'thesis',
  REPORT: 'report',
  DATASET: 'dataset',
  WEBPAGE: 'webpage',
  PREPRINT: 'article',
  SOFTWARE: 'software',
  OTHER: 'article-journal',
};

const referenceKey = (reference: ReferenceLike): string =>
  reference.citationKey?.trim() || reference.id;

const authorsToCsl = (
  authors: string | null | undefined,
): { family: string; given?: string }[] => {
  if (!isNonEmptyString(authors)) return [];
  return authors
    .split(';')
    .map((name) => name.trim())
    .filter((name) => name.length > 0)
    .map((name) => {
      if (name.includes(',')) {
        const [family, ...givenParts] = name.split(',');
        const given = givenParts.join(',').trim();
        return { family: family.trim(), ...(given ? { given } : {}) };
      }
      const parts = name.split(/\s+/);
      const family = parts.at(-1) ?? name;
      const given = parts.slice(0, -1).join(' ');
      return { family, ...(given ? { given } : {}) };
    });
};

const warnedReferenceIds = new Set<string>();

const warnInvalidCslJsonOnce = (reference: ReferenceLike) => {
  if (warnedReferenceIds.has(reference.id)) return;
  warnedReferenceIds.add(reference.id);
  // oxlint-disable-next-line no-console
  console.warn(
    `Reference "${referenceKey(reference)}" has invalid CSL-JSON; using its structured fields instead.`,
  );
};

export const referenceToCslItem = (
  reference: ReferenceLike,
): Record<string, unknown> => {
  const id = referenceKey(reference);
  if (isNonEmptyString(reference.cslJson)) {
    try {
      const parsed: unknown = JSON.parse(reference.cslJson);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        !Array.isArray(parsed) &&
        'type' in parsed &&
        isNonEmptyString(parsed.type)
      ) {
        return { ...parsed, id };
      }
      warnInvalidCslJsonOnce(reference);
    } catch {
      warnInvalidCslJsonOnce(reference);
    }
  }

  return {
    id,
    type:
      CSL_TYPE_BY_REFERENCE_TYPE[reference.cslType ?? 'OTHER'] ??
      'article-journal',
    title: reference.name ?? '',
    author: authorsToCsl(reference.authors),
    ...(reference.year === null || reference.year === undefined
      ? {}
      : { issued: { 'date-parts': [[reference.year]] } }),
    ...(isNonEmptyString(reference.containerTitle)
      ? { 'container-title': reference.containerTitle }
      : {}),
    ...(isNonEmptyString(reference.volume) ? { volume: reference.volume } : {}),
    ...(isNonEmptyString(reference.issue) ? { issue: reference.issue } : {}),
    ...(isNonEmptyString(reference.pages) ? { page: reference.pages } : {}),
    ...(isNonEmptyString(reference.doi) ? { DOI: reference.doi } : {}),
    ...(isNonEmptyString(reference.url) ? { URL: reference.url } : {}),
  };
};

// Surnames as they are read in a sentence, from what the style is given.
const cslSurnames = (item: Record<string, unknown>): string[] => {
  const names = [item.author, item.editor].find(
    (value) => Array.isArray(value) && value.length > 0,
  );
  return (Array.isArray(names) ? names : []).flatMap((name: unknown) => {
    if (typeof name !== 'object' || name === null) return [];
    const { family, literal, ...parts } = name as Record<string, unknown>;
    if (!isNonEmptyString(family)) {
      return isNonEmptyString(literal) ? [literal] : [];
    }
    const particle = parts['non-dropping-particle'];
    return [isNonEmptyString(particle) ? `${particle} ${family}` : family];
  });
};

export type ManuscriptCiteprocEngine = {
  isNumericStyle: boolean;
  surnamesByKey: Map<string, string[]>;
  itemKeys: string[];
  knownItemKeys: Set<string>;
  processor: Engine;
};

export const createCiteprocEngine = async ({
  styleId,
  references,
}: {
  styleId: string;
  references: ReferenceLike[];
}): Promise<ManuscriptCiteprocEngine | null> => {
  const styleXml = resolveCslStyleXml(styleId);
  if (styleXml === null) return null;

  const items = references.map(referenceToCslItem);
  const itemsById = new Map(
    items.map((item) => [String(item.id), item] as const),
  );
  const itemKeys = [...itemsById.keys()];

  // citeproc-js is AGPL-3.0 licensed. Load it only for an active CSL style.
  const { default: Citeproc } = await import('citeproc');
  const processor = new Citeproc.Engine(
    {
      retrieveLocale: () => localeEnUsXml,
      retrieveItem: (id) =>
        itemsById.get(id) ?? { id, type: 'article-journal' },
    },
    styleXml,
    'en-US',
  );

  return {
    isNumericStyle: /\bcitation-format="numeric"/.test(styleXml),
    surnamesByKey: new Map(
      [...itemsById].map(([key, item]) => [key, cslSurnames(item)]),
    ),
    itemKeys,
    knownItemKeys: new Set(itemKeys),
    processor,
  };
};

const plainTextFromHtml = (html: string): string =>
  decodeXmlEntities(
    html
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );

// A raised citation number stays raised: "Evidence²", not "Evidence2".
const citationLabelFromHtml = (html: string): string =>
  plainTextFromHtml(
    html.replace(/<sup>([\d\s,–-]+)<\/sup>/g, (_match, numbers: string) =>
      toSuperscript(numbers.replace(/[–-]/g, '⁻')),
    ),
  );

export const cslClusterKey = (citationKeys: string[]): string =>
  citationKeys.join('\u001f');

// CSL wants the locator split into a label and a value ("p. 42" → page, "42").
// Anything it has no label for (Pandoc's rule) is free text and travels as the
// citation suffix instead, so it still reaches the rendered citation.
const CSL_LOCATOR_LABELS: Record<string, string> = {
  bk: 'book',
  book: 'book',
  chap: 'chapter',
  chapter: 'chapter',
  ch: 'chapter',
  col: 'column',
  column: 'column',
  fig: 'figure',
  figure: 'figure',
  fol: 'folio',
  folio: 'folio',
  iss: 'issue',
  issue: 'issue',
  l: 'line',
  line: 'line',
  n: 'note',
  note: 'note',
  op: 'opus',
  opus: 'opus',
  p: 'page',
  pp: 'page',
  page: 'page',
  pages: 'page',
  para: 'paragraph',
  paragraph: 'paragraph',
  pt: 'part',
  part: 'part',
  sec: 'section',
  section: 'section',
  'sub verbo': 'sub verbo',
  sv: 'sub verbo',
  v: 'verse',
  verse: 'verse',
  vol: 'volume',
  volume: 'volume',
};

type CslLocator = {
  locator?: string;
  label?: string;
  suffix?: string;
};

export const cslLocatorFromText = (locator: string): CslLocator => {
  const value = locator.trim();
  if (value.length === 0) return {};
  // A bare number is a page, the way Pandoc reads `[@key, 42]`.
  if (/^\d+(?:\s*[-–,]\s*\d+)*$/.test(value)) {
    return { locator: value, label: 'page' };
  }
  const match = /^([A-Za-z]+)\.?\s+(\S.*)$/.exec(value);
  if (match === null) return { suffix: value };
  const label = CSL_LOCATOR_LABELS[match[1].toLowerCase()];
  return label === undefined
    ? { suffix: value }
    : { locator: match[2].trim(), label };
};

export const formatCslCitations = (
  engine: ManuscriptCiteprocEngine,
  clusters: readonly CitationClusterInput[],
): string[] => {
  const labels = clusters.map(() => '[?]');
  const orderedKeys = [
    ...new Set([
      ...clusters
        .flatMap(citationClusterItemKeys)
        .filter((key) => engine.knownItemKeys.has(key)),
      ...engine.itemKeys,
    ]),
  ];
  engine.processor.updateItems(orderedKeys);

  const precedingCitations: [string, number][] = [];
  clusters.forEach((cluster, clusterIndex) => {
    const citationItems = toCitationClusterItems(cluster)
      .filter((item) => engine.knownItemKeys.has(item.citationKey))
      .map((item) => {
        const { locator, label, suffix } = cslLocatorFromText(item.locator);
        const trailing = [suffix, item.suffix]
          .filter((part) => part !== undefined && part.length > 0)
          .join(' ');
        return {
          id: item.citationKey,
          ...(locator === undefined ? {} : { locator, label }),
          ...(item.prefix.length > 0 ? { prefix: item.prefix } : {}),
          ...(trailing.length > 0 ? { suffix: trailing } : {}),
          ...(item.suppressAuthor ? { 'suppress-author': true } : {}),
        };
      });
    if (citationItems.length === 0) return;

    // A numbered style has no words for the authors, so they are added below.
    const isComposite = isNarrativeCluster(cluster) && !engine.isNumericStyle;
    const citationID = `manuscript-citation-${clusterIndex}`;
    const [, updates] = engine.processor.processCitationCluster(
      {
        citationID,
        citationItems,
        properties: {
          noteIndex: clusterIndex + 1,
          ...(isComposite ? { mode: 'composite' as const } : {}),
        },
      },
      precedingCitations,
      [],
    );
    for (const [updatedIndex, html] of updates) {
      labels[updatedIndex] = citationLabelFromHtml(html);
    }
    precedingCitations.push([citationID, clusterIndex + 1]);
  });

  return labels.map((label, index) => {
    const cluster = clusters[index];
    const [key] = citationClusterItemKeys(cluster);
    const surnames = engine.surnamesByKey.get(key);
    if (surnames === undefined || !isNarrativeCluster(cluster)) return label;
    if (engine.isNumericStyle) {
      return joinNarrativeNumber(joinNarrativeAuthors(surnames), label);
    }
    // Styles that write "&" inside parentheses write "and" in a sentence.
    return surnames.length > 1 ? label.replace(' & ', ' and ') : label;
  });
};

export type CslBibliographyEntry = {
  key: string;
  text: string;
  html?: string;
};

export const formatCslBibliography = (
  engine: ManuscriptCiteprocEngine,
): CslBibliographyEntry[] => {
  const result = engine.processor.makeBibliography();
  if (result === false) return [];
  const [metadata, htmlEntries] = result;
  const orderedKeys = metadata.entry_ids.map(([key]) => key);
  return htmlEntries.map((html, index) => ({
    key: orderedKeys[index] ?? `entry-${index}`,
    text: plainTextFromHtml(html),
    html,
  }));
};
