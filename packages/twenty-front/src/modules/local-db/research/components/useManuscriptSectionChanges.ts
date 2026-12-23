import { isDefined } from 'twenty-shared/utils';

import {
  type FigureLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

// What can be changed about a section besides its text.
export const useManuscriptSectionChanges = ({
  section,
  sections,
  figures,
  onChanged,
}: {
  section: SectionLike;
  sections: SectionLike[];
  figures: FigureLike[];
  onChanged: () => void;
}) => {
  const { updateOneRecord } = useUpdateOneRecord();
  const { enqueueErrorSnackBar } = useSnackBar();
  const peers = sections.filter(
    (candidate) => candidate.placement === section.placement,
  );
  const peerIndex = peers.findIndex((candidate) => candidate.id === section.id);

  const updateSection = async (
    values: Record<string, unknown>,
  ): Promise<boolean> => {
    try {
      await updateOneRecord({
        objectNameSingular: 'manuscriptSection',
        idToUpdate: section.id,
        updateOneRecordInput: values,
      });
    } catch {
      enqueueErrorSnackBar({ message: 'Could not save section metadata' });
      return false;
    }
    onChanged();
    return true;
  };

  const moveSection = (direction: -1 | 1) => {
    const adjacent = peers[peerIndex + direction];
    if (!isDefined(adjacent)) return;
    const currentOrder = section.orderIndex ?? peerIndex;
    const adjacentOrder = adjacent.orderIndex ?? peerIndex + direction;
    void Promise.all([
      updateOneRecord({
        objectNameSingular: 'manuscriptSection',
        idToUpdate: section.id,
        updateOneRecordInput: { orderIndex: adjacentOrder },
      }),
      updateOneRecord({
        objectNameSingular: 'manuscriptSection',
        idToUpdate: adjacent.id,
        updateOneRecordInput: { orderIndex: currentOrder },
      }),
    ])
      .then(onChanged)
      .catch(() =>
        enqueueErrorSnackBar({ message: 'Could not reorder section' }),
      );
  };

  const changePlacement = (placement: string) => {
    const placementPeers = sections.filter(
      (candidate) => candidate.placement === placement,
    );
    const nextOrder =
      Math.max(
        -1,
        ...placementPeers.map((candidate) => candidate.orderIndex ?? -1),
      ) + 1;
    const assetPlacement = placement === 'SUPPLEMENT' ? 'SUPPLEMENT' : 'MAIN';
    const linkedFigures = figures.filter(
      (figure) => figure.sectionId === section.id,
    );
    void Promise.all([
      updateOneRecord({
        objectNameSingular: 'manuscriptSection',
        idToUpdate: section.id,
        updateOneRecordInput: { placement, orderIndex: nextOrder },
      }),
      ...linkedFigures.map((figure) =>
        updateOneRecord({
          objectNameSingular: 'figure',
          idToUpdate: figure.id,
          updateOneRecordInput: { placement: assetPlacement },
        }),
      ),
    ])
      .then(onChanged)
      .catch(() => enqueueErrorSnackBar({ message: 'Could not move section' }));
  };

  return {
    updateSection,
    moveSection,
    changePlacement,
    canMoveUp: peerIndex > 0,
    canMoveDown: peerIndex >= 0 && peerIndex < peers.length - 1,
  };
};
