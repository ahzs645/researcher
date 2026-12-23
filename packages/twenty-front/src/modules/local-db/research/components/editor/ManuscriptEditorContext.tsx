import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  buildCitationContext,
  citationClusterKey,
  type CitationContext,
  extractCitationClusterItems,
} from '@/local-db/research/manuscript/manuscriptCitations';
import {
  createCiteprocEngine,
  formatCslCitations,
  isVendoredCslStyleId,
} from '@/local-db/research/manuscript/manuscriptCiteproc';
import {
  type CitationClusterItem,
  emptyCitationItem,
} from '@/local-db/research/manuscript/manuscriptCitationTokens';
import {
  buildAssetLookup,
  numberAssets,
} from '@/local-db/research/manuscript/manuscriptNumbering';
import {
  type FigureLike,
  type JournalStyle,
  type NumberedFigure,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

type ManuscriptEditorContextValue = {
  assetLookup: Map<string, NumberedFigure>;
  citationContext: CitationContext;
  // What the paper's citation style prints, by `citationClusterKey`.
  citationLabels: ReadonlyMap<string, string>;
  figures: NumberedFigure[];
  isCitationStyleLoading: boolean;
  references: ReferenceLike[];
};

const ManuscriptEditorContext = createContext<
  ManuscriptEditorContextValue | undefined
>(undefined);

type StyledCitations = {
  styleId: string;
  isNumericStyle: boolean;
  labels: ReadonlyMap<string, string>;
};

const NO_LABELS: ReadonlyMap<string, string> = new Map();

type ManuscriptEditorContextProviderProps = {
  children: ReactNode;
  citationKeys: string[];
  figures: FigureLike[];
  references: ReferenceLike[];
  sections?: SectionLike[];
  style: JournalStyle;
};

const referenceKey = (reference: ReferenceLike): string =>
  reference.citationKey?.trim() || reference.id;

export const ManuscriptEditorContextProvider = ({
  children,
  citationKeys,
  figures,
  references,
  sections,
  style,
}: ManuscriptEditorContextProviderProps) => {
  const [styledCitations, setStyledCitations] =
    useState<StyledCitations | null>(null);
  const [isCitationStyleLoading, setIsCitationStyleLoading] = useState(false);
  const coreValue = useMemo(() => {
    const referencesByKey = new Map<string, ReferenceLike>();
    references.forEach((reference) =>
      referencesByKey.set(referenceKey(reference), reference),
    );
    const orderedKeys = [...citationKeys];
    const seenKeys = new Set(orderedKeys);
    references.forEach((reference) => {
      const key = referenceKey(reference);
      if (!seenKeys.has(key)) {
        orderedKeys.push(key);
        seenKeys.add(key);
      }
    });
    const { context } = buildCitationContext(
      orderedKeys,
      referencesByKey,
      style.citationMode,
    );
    const numberedFigures = numberAssets(figures, style, sections);
    return {
      assetLookup: buildAssetLookup(numberedFigures),
      citationContext: context,
      figures: numberedFigures,
      references,
    };
  }, [citationKeys, figures, references, sections, style]);
  const citationStyleId = style.citationStyleId;
  // A source on its own, a group, one with a page and one in the sentence all
  // print differently, and only the style knows how.
  const clusters = useMemo(() => {
    const byKey = new Map<string, CitationClusterItem[]>();
    for (const cluster of [
      ...citationKeys.map((key) => [emptyCitationItem(key)]),
      ...(sections ?? []).flatMap(({ content }) =>
        extractCitationClusterItems(
          content ?? '',
          coreValue.citationContext.referencesByKey,
        ),
      ),
    ]) {
      byKey.set(citationClusterKey(cluster), cluster);
    }
    return byKey;
  }, [citationKeys, coreValue, sections]);
  const clusterSignature = [...clusters.keys()].join('|');

  useEffect(() => {
    if (!isVendoredCslStyleId(citationStyleId)) {
      setStyledCitations(null);
      setIsCitationStyleLoading(false);
      return;
    }
    let isActive = true;
    setIsCitationStyleLoading(true);
    void createCiteprocEngine({ styleId: citationStyleId, references })
      .then((engine) => {
        if (!isActive || engine === null) return;
        const labels = formatCslCitations(engine, [...clusters.values()]);
        setStyledCitations({
          styleId: citationStyleId,
          isNumericStyle: engine.isNumericStyle,
          labels: new Map(
            [...clusters.keys()].map((key, index) => [key, labels[index]]),
          ),
        });
      })
      .catch(() => {
        if (isActive) setStyledCitations(null);
      })
      .finally(() => {
        if (isActive) setIsCitationStyleLoading(false);
      });
    return () => {
      isActive = false;
    };
    // The signature stands for the clusters, which are new objects each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [citationStyleId, clusterSignature, references]);

  const value = useMemo<ManuscriptEditorContextValue>(() => {
    const current =
      styledCitations?.styleId === citationStyleId ? styledCitations : null;
    return {
      ...coreValue,
      // Until the style has printed a new citation, it is shown in its manner.
      citationContext:
        current?.isNumericStyle === false
          ? { ...coreValue.citationContext, mode: 'AUTHOR_DATE' }
          : coreValue.citationContext,
      citationLabels: current?.labels ?? NO_LABELS,
      isCitationStyleLoading,
    };
  }, [citationStyleId, coreValue, isCitationStyleLoading, styledCitations]);

  return (
    <ManuscriptEditorContext.Provider value={value}>
      {children}
    </ManuscriptEditorContext.Provider>
  );
};

export const useManuscriptEditorContext = (): ManuscriptEditorContextValue => {
  const value = useContext(ManuscriptEditorContext);
  if (value === undefined) {
    throw new Error(
      'Manuscript editor nodes must render inside ManuscriptEditorContextProvider',
    );
  }
  return value;
};

export const manuscriptReferenceKey = referenceKey;
