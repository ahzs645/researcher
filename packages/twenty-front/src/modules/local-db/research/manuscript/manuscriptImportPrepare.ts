import { isDefined } from 'twenty-shared/utils';

import { reconcileImportedCitations } from './manuscriptCitationReconcile';
import {
  extractCaptionOnlyFigures,
  extractImagesToFigures,
  extractNumberedEquations,
  extractTablesToFigures,
  linkImportedAssetReferences,
  type ImportedDocument,
  type ImportedFigureDraft,
  type ImportedSectionDraft,
} from './manuscriptDocImport';
import {
  preparePortableResearchPaperImport,
  type PreparedPortableResearchPaperImport,
} from './manuscriptPortableImport';
import { rewriteFigureKeysInRecord } from './manuscriptFigureKeyRewrite';
import { type ReferenceDraft } from './manuscriptReferenceImport';
import {
  dedupeReferenceDrafts,
  referenceIdentity,
} from './manuscriptReferenceStore';
import { type ReferenceLike } from './manuscriptTypes';

export type PreparedStandardManuscriptImport = {
  sections: ImportedSectionDraft[];
  references: ReferenceDraft[];
  linkedCount: number;
  figures: ImportedFigureDraft[];
  linkedAssetCount: number;
  tableCount: number;
  imageCount: number;
  portable: false;
};

export type PreparedManuscriptImport =
  | PreparedStandardManuscriptImport
  | PreparedPortableResearchPaperImport;

export type ExistingImportReference = Pick<
  ReferenceLike,
  'id' | 'doi' | 'citationKey' | 'name' | 'year'
>;

export type PrepareManuscriptImportOptions = {
  existingReferences?: ExistingImportReference[];
  existingFigureRefKeys?: string[];
};

const rewriteCitationKeysInText = (
  text: string,
  rewrites: ReadonlyMap<string, string>,
): string =>
  text.replace(/@([A-Za-z0-9_][\w:.-]*)/g, (token, citationKey: string) =>
    rewrites.has(citationKey) ? `@${rewrites.get(citationKey)}` : token,
  );

const rewriteCitationKeys = (
  sections: ImportedSectionDraft[],
  rewrites: ReadonlyMap<string, string>,
): ImportedSectionDraft[] =>
  sections.map((section) => {
    const content = rewriteCitationKeysInText(section.content, rewrites);
    return content === section.content ? section : { ...section, content };
  });

const rewriteFigureCitationKeys = <
  TFigure extends { caption?: string; tableData?: string },
>(
  figures: TFigure[],
  rewrites: ReadonlyMap<string, string>,
): TFigure[] =>
  figures.map((figure) => ({
    ...figure,
    ...(figure.caption !== undefined
      ? { caption: rewriteCitationKeysInText(figure.caption, rewrites) }
      : {}),
    ...(figure.tableData !== undefined
      ? { tableData: rewriteCitationKeysInText(figure.tableData, rewrites) }
      : {}),
  }));

const dedupePreparedReferences = (
  sections: ImportedSectionDraft[],
  references: ReferenceDraft[],
  existingReferences: ExistingImportReference[],
): {
  sections: ImportedSectionDraft[];
  references: ReferenceDraft[];
  citationKeyRewrites: ReadonlyMap<string, string>;
} => {
  const { added } = dedupeReferenceDrafts(existingReferences, references);
  const targetKeyByIdentity = new Map<string, string>();
  for (const reference of [...existingReferences, ...added]) {
    const citationKey = reference.citationKey?.trim();
    if (citationKey !== undefined && citationKey.length > 0) {
      targetKeyByIdentity.set(referenceIdentity(reference), citationKey);
    }
  }

  const rewrites = new Map<string, string>();
  for (const reference of references) {
    const sourceKey = reference.citationKey?.trim();
    const targetKey = targetKeyByIdentity.get(referenceIdentity(reference));
    if (
      sourceKey !== undefined &&
      sourceKey.length > 0 &&
      targetKey !== undefined &&
      sourceKey !== targetKey
    ) {
      rewrites.set(sourceKey, targetKey);
    }
  }
  return {
    sections: rewriteCitationKeys(sections, rewrites),
    references: added,
    citationKeyRewrites: rewrites,
  };
};

const uniquePortableFigureKeys = (
  preparedImport: PreparedPortableResearchPaperImport,
  existingFigureRefKeys: string[],
): PreparedPortableResearchPaperImport => {
  const usedRefKeys = new Set(existingFigureRefKeys);
  const rewrites = new Map<string, string>();
  const figures = preparedImport.figures.map((figure) => {
    const refKeyBase = figure.refKey;
    let refKey = refKeyBase;
    let duplicateIndex = 2;
    while (usedRefKeys.has(refKey)) {
      refKey = `${refKeyBase}-${duplicateIndex}`;
      duplicateIndex += 1;
    }
    usedRefKeys.add(refKey);
    if (refKey !== refKeyBase) rewrites.set(refKeyBase, refKey);
    return refKey === refKeyBase ? figure : { ...figure, refKey };
  });
  if (rewrites.size === 0) return { ...preparedImport, figures };

  // The incoming paper keeps pointing at its own figures wherever it cites
  // them, captions and tables included.
  const keptKeys = preparedImport.figures
    .map(({ refKey }) => refKey)
    .filter((refKey) => !rewrites.has(refKey));
  const rewriteRecord = <TRecord extends object>(
    objectName: string,
    record: TRecord,
  ): TRecord => ({
    ...record,
    ...rewriteFigureKeysInRecord(
      objectName,
      record as Record<string, unknown>,
      rewrites,
      keptKeys,
    ),
  });
  return {
    ...preparedImport,
    sections: preparedImport.sections.map((section) =>
      rewriteRecord('manuscriptSection', section),
    ),
    figures: figures.map((figure) => rewriteRecord('figure', figure)),
  };
};

export const prepareManuscriptImport = (
  document: ImportedDocument,
  reconcile: boolean,
  options: PrepareManuscriptImportOptions = {},
): PreparedManuscriptImport => {
  const existingReferences = options.existingReferences ?? [];
  const existingFigureRefKeys = options.existingFigureRefKeys ?? [];
  if (document.portablePackage !== undefined) {
    const portableImport = uniquePortableFigureKeys(
      preparePortableResearchPaperImport(
        document.portablePackage,
        document.sections,
      ),
      existingFigureRefKeys,
    );
    const deduped = dedupePreparedReferences(
      portableImport.sections,
      portableImport.references,
      existingReferences,
    );
    return {
      ...portableImport,
      sections: deduped.sections,
      references: deduped.references,
      figures: rewriteFigureCitationKeys(
        portableImport.figures,
        deduped.citationKeyRewrites,
      ),
    };
  }

  const usedRefKeys = new Set(existingFigureRefKeys);
  const suppressedAssetLineSignatures = new Set(
    document.suppressedAssetLineSignatures ?? [],
  );
  const images = extractImagesToFigures(
    document.sections,
    0,
    usedRefKeys,
    suppressedAssetLineSignatures,
  );
  const tables = extractTablesToFigures(
    images.sections,
    images.figures.length,
    usedRefKeys,
    suppressedAssetLineSignatures,
  );
  const captionFigures = extractCaptionOnlyFigures(
    tables.sections,
    images.figures.length + tables.figures.length,
    usedRefKeys,
    suppressedAssetLineSignatures,
  );
  const equations = extractNumberedEquations(
    captionFigures.sections,
    images.figures.length +
      tables.figures.length +
      captionFigures.figures.length,
    usedRefKeys,
  );
  const linkedAssets = linkImportedAssetReferences(equations.sections, [
    ...images.figures,
    ...tables.figures,
    ...captionFigures.figures,
    ...equations.figures,
  ]);
  const reconciled = reconcile
    ? reconcileImportedCitations(linkedAssets.sections, linkedAssets.figures)
    : {
        sections: linkedAssets.sections,
        figures: linkedAssets.figures,
        references: [],
        linkedCount: 0,
        style: 'none' as const,
      };
  const deduped = dedupePreparedReferences(
    reconciled.sections,
    reconciled.references,
    existingReferences,
  );
  const sections = deduped.sections.map((section) =>
    (section.sectionType === 'TITLE_PAGE' && isDefined(document.authorLine)) ||
    (section.sectionType === 'REFERENCES' &&
      deduped.references.length === 0 &&
      /see (?:the )?journal.+instructions/i.test(section.name))
      ? { ...section, includeInExport: false }
      : section,
  );

  return {
    sections,
    references: deduped.references,
    linkedCount: reconciled.linkedCount,
    figures: rewriteFigureCitationKeys(
      reconciled.figures,
      deduped.citationKeyRewrites,
    ),
    linkedAssetCount: linkedAssets.linkedCount,
    tableCount: tables.figures.length,
    imageCount: images.figures.length + captionFigures.figures.length,
    portable: false,
  };
};
