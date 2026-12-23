import { isNonEmptyString } from '@sniptt/guards';

import { type ReferenceLike } from '@/local-db/research/manuscript/manuscriptTypes';

// The data, code and samples behind a paper, each with the place it can be
// found and the reference that cites it.

export const RESEARCH_ASSET_KINDS = [
  { value: 'DATA', label: 'Data', statement: 'Data availability' },
  { value: 'CODE', label: 'Code', statement: 'Code availability' },
  { value: 'SAMPLE', label: 'Samples', statement: 'Sample availability' },
  { value: 'VIDEO', label: 'Video', statement: 'Video supplement' },
  {
    value: 'NOTEBOOK',
    label: 'Interactive environment',
    statement: 'Interactive computing environment',
  },
] as const;

export type ResearchAssetKind = (typeof RESEARCH_ASSET_KINDS)[number]['value'];

export type ResearchAsset = {
  id: string;
  kind: ResearchAssetKind;
  title: string;
  doi?: string;
  url?: string;
  // Why it is not public, or how to get it.
  accessNote?: string;
  // The citation key of the reference that cites it. Found by DOI if absent.
  referenceKey?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const TEXT_FIELDS = ['doi', 'url', 'accessNote', 'referenceKey'] as const;

export const parseResearchAssets = (
  value: string | null | undefined,
): ResearchAsset[] => {
  if (!isNonEmptyString(value)) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((item, index): ResearchAsset[] => {
    if (!isRecord(item)) return [];
    const kind = RESEARCH_ASSET_KINDS.find(
      (candidate) => candidate.value === item.kind,
    )?.value;
    if (kind === undefined) return [];
    const asset: ResearchAsset = {
      id: typeof item.id === 'string' ? item.id : `asset-${index + 1}`,
      kind,
      title: typeof item.title === 'string' ? item.title : '',
    };
    for (const field of TEXT_FIELDS) {
      const text = item[field];
      if (typeof text === 'string' && text.trim().length > 0) {
        asset[field] = text;
      }
    }
    return [asset];
  });
};

export const serializeResearchAssets = (assets: ResearchAsset[]): string =>
  assets.length === 0 ? '' : JSON.stringify(assets);

export const normalizeDoi = (
  value: string | null | undefined,
): string | undefined =>
  /\b10\.\d{4,9}\/[^\s"<>]+/i
    .exec(value ?? '')?.[0]
    .replace(/[.,;)\]]+$/, '')
    .toLowerCase();

const referenceKeyOf = (reference: ReferenceLike): string =>
  reference.citationKey?.trim() || reference.id;

export const referenceKeyOfAsset = (
  asset: ResearchAsset,
  references: ReferenceLike[],
): string | undefined => {
  if (isNonEmptyString(asset.referenceKey)) {
    const chosen = references.find(
      (reference) => referenceKeyOf(reference) === asset.referenceKey,
    );
    if (chosen !== undefined) return asset.referenceKey;
  }
  const doi = normalizeDoi(asset.doi) ?? normalizeDoi(asset.url);
  if (doi === undefined) return undefined;
  const cited = references.find(
    (reference) =>
      normalizeDoi(reference.doi) === doi ||
      normalizeDoi(reference.url) === doi,
  );
  return cited === undefined ? undefined : referenceKeyOf(cited);
};

// One line for each asset, from what the author filled in. The citation is
// added where the paper has a reference for it.
export const availabilityStatement = (
  assets: ResearchAsset[],
  references: ReferenceLike[],
): string =>
  assets
    .filter((asset) => asset.title.trim().length > 0)
    .map((asset) => {
      const title = asset.title.trim().replace(/\.$/, '');
      const doi = normalizeDoi(asset.doi);
      const link =
        doi === undefined ? asset.url?.trim() : `https://doi.org/${doi}`;
      const key = referenceKeyOfAsset(asset, references);
      const citation = key === undefined ? '' : ` [@${key}]`;
      const note = isNonEmptyString(asset.accessNote)
        ? ` ${asset.accessNote.trim().replace(/([^.!?])$/, '$1.')}`
        : '';
      if (!isNonEmptyString(link)) return `${title}${citation}.${note}`;
      return `${title}: ${link}${citation}.${note}`;
    })
    .join('\n\n');
