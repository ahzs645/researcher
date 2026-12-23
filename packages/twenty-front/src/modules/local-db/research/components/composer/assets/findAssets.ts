import { resolveCrossReferences } from '@/local-db/research/manuscript/manuscriptCrossReference';
import { resolveFigureImage } from '@/local-db/research/manuscript/manuscriptImages';
import {
  inlineMarkupToPlainText,
  markInlineText,
} from '@/local-db/research/manuscript/manuscriptInlineMath';
import {
  buildAssetLookup,
  resolveAssetKey,
} from '@/local-db/research/manuscript/manuscriptNumbering';
import {
  type FigureLike,
  type NumberedFigure,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

export type AssetFilter = {
  search: string;
  // An asset kind such as TABLE, or ALL.
  kind: string;
  isOnlyProblems: boolean;
};

const hasText = (value?: string | null): boolean =>
  typeof value === 'string' && value.trim().length > 0;

// The first line of the caption as it will read in print.
export const readableAssetTitle = (
  figure: FigureLike,
  figures: NumberedFigure[],
): string => {
  const source = hasText(figure.caption) ? figure.caption : figure.name;
  const line = source?.trim().split(/\r?\n/, 1)[0]?.trim() ?? '';
  return inlineMarkupToPlainText(
    markInlineText(resolveCrossReferences(line, figures).text),
  );
};

// The assets the text refers to. Its place, `[[asset:key]]`, does not count.
export const findMentionedAssetIds = (
  figures: NumberedFigure[],
  sections: SectionLike[],
): Set<string> => {
  const lookup = buildAssetLookup(figures);
  const mentioned = new Set<string>();
  for (const { content } of sections) {
    for (const [, key] of (content ?? '').matchAll(/\[#([^\]\s]+)\]/g)) {
      const asset = resolveAssetKey(key, lookup);
      if (asset !== undefined) mentioned.add(asset.id);
    }
  }
  return mentioned;
};

// What still has to be done to one asset, in words short enough for a list.
export const findAssetProblems = (
  figure: FigureLike,
  mentionedIds: Set<string>,
): string[] => {
  const problems: string[] = [];
  const kind = figure.assetKind ?? 'FIGURE';
  if (!hasText(figure.caption) && kind !== 'EQUATION') {
    problems.push('No caption');
  }
  if (kind === 'TABLE') {
    if (
      !hasText(figure.tableData) &&
      resolveFigureImage(figure).kind === 'none'
    )
      problems.push('Empty table');
  } else if (kind === 'EQUATION') {
    if (!hasText(figure.equationLatex)) problems.push('Empty equation');
  } else if (
    kind !== 'BOX' &&
    resolveFigureImage(figure).kind === 'none' &&
    !hasText(figure.diagramSource)
  ) {
    problems.push('No image yet');
  }
  // Many equations are never referred to, which is fine.
  if (!mentionedIds.has(figure.id) && kind !== 'EQUATION') {
    problems.push('Not mentioned in the text');
  }
  return problems;
};

export const filterAssets = (
  figures: NumberedFigure[],
  mentionedIds: Set<string>,
  { search, kind, isOnlyProblems }: AssetFilter,
): NumberedFigure[] => {
  const query = search.trim().toLocaleLowerCase();
  return figures.filter((figure) => {
    if (kind !== 'ALL' && (figure.assetKind ?? 'FIGURE') !== kind) return false;
    if (
      query.length > 0 &&
      ![figure.label, figure.refKey, figure.name, figure.caption].some(
        (value) => value?.toLocaleLowerCase().includes(query),
      )
    ) {
      return false;
    }
    return (
      !isOnlyProblems || findAssetProblems(figure, mentionedIds).length > 0
    );
  });
};
