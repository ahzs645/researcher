import { useCallback } from 'react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { announceWorkspaceChange } from '@/local-db/data-source/workspaceChanges';
import {
  deriveFigureNameFromCaption,
  uniqueFigureKey,
} from '@/local-db/research/components/composer/manuscriptFigurePanelUtils';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { type CombinedPart } from '@/local-db/research/manuscript/manuscriptFigureCombine';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';
import {
  replaceCombinedFigures,
  restoreCombinedFigures,
} from '@/local-db/research/replaceCombinedFigures';
import { useCreateOneRecord } from '@/object-record/hooks/useCreateOneRecord';
import { useDeleteOneRecord } from '@/object-record/hooks/useDeleteOneRecord';

export type CombineManuscriptFiguresInput = {
  parts: CombinedPart[];
  source: string;
  caption: string;
  replacesParts: boolean;
};

type UseCombineManuscriptFiguresArgs = {
  manuscriptId: string;
  figures: FigureLike[];
};

const announce = (changed: { objectName: string; id: string }[]) => {
  const { db } = getBridgeDataSource();
  for (const objectName of new Set(
    changed.map((record) => record.objectName),
  )) {
    announceWorkspaceChange(
      {
        databaseName: db.name,
        objectName,
        recordIds: changed
          .filter((record) => record.objectName === objectName)
          .map(({ id }) => id),
      },
      { isUnknownHere: true },
    );
  }
};

// Stores the combined figure and, unless the separate ones are kept, puts it
// in their place. Answers with a way back, or null when nothing was replaced.
export const useCombineManuscriptFigures = ({
  manuscriptId,
  figures,
}: UseCombineManuscriptFiguresArgs) => {
  const { flush } = useManuscriptSaveStatus();
  const { createOneRecord } = useCreateOneRecord({
    objectNameSingular: 'figure',
  });
  const { deleteOneRecord } = useDeleteOneRecord({
    objectNameSingular: 'figure',
  });

  return useCallback(
    async ({
      parts,
      source,
      caption,
      replacesParts,
    }: CombineManuscriptFiguresInput): Promise<
      (() => Promise<void>) | null
    > => {
      // Text still held by an open form may cite the separate figures.
      await flush();
      const [{ figure: first }] = parts;
      const joined = (key: 'altText' | 'credit') =>
        parts
          .map(({ figure }) => figure[key]?.trim() ?? '')
          .filter((text) => text.length > 0)
          .join(' ');
      const combinedKey = uniqueFigureKey(
        // Keys are cut to 24 characters, which would drop the ending.
        `${(first.refKey?.trim() || 'figure').slice(0, 17)}-panels`,
        figures.map((figure) => figure.refKey),
        `asset-${Date.now()}`,
      );
      const combined = await createOneRecord({
        name: deriveFigureNameFromCaption(caption) || 'Untitled figure',
        manuscriptId,
        assetKind: 'FIGURE',
        placement: first.placement ?? 'MAIN',
        ...(first.sectionId ? { sectionId: first.sectionId } : {}),
        refKey: combinedKey,
        caption,
        altText: joined('altText'),
        credit: joined('credit'),
        imageUrl: '',
        imageSource: 'DIAGRAM',
        diagramSource: source,
        orderIndex: replacesParts
          ? (first.orderIndex ?? figures.length)
          : figures.length,
      });
      if (!replacesParts) return null;

      const { db } = getBridgeDataSource();
      const combinedId = combined.id;
      try {
        const changed = await replaceCombinedFigures({
          database: db,
          manuscriptId,
          combinedKey,
          combinedId,
          parts,
        });
        const changedRecords = [
          ...changed.map(({ objectName, after }) => ({
            objectName,
            id: after.id,
          })),
          { objectName: 'figure', id: combinedId },
        ];
        announce(changedRecords);
        return async () => {
          await restoreCombinedFigures({ database: db, combinedId, changed });
          announce(changedRecords);
        };
      } catch (error) {
        // Nothing was replaced, so the new figure would only be a double.
        await deleteOneRecord(combinedId);
        throw error;
      }
    },
    [createOneRecord, deleteOneRecord, figures, flush, manuscriptId],
  );
};
