import { IconDotsVertical } from 'twenty-ui/display';

import { useDeletedSnackBar } from '@/local-db/research/components/composer/hooks/useDeletedSnackBar';
import { ResearchMenu } from '@/local-db/research/components/interface/ResearchMenu';
import { useManuscriptSectionChanges } from '@/local-db/research/components/useManuscriptSectionChanges';
import {
  type FigureLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

type ManuscriptSectionActionsMenuProps = {
  section: SectionLike;
  sections: SectionLike[];
  figures: FigureLike[];
  onChanged: () => void;
  onDelete: () => Promise<void>;
  onDuplicate: () => Promise<void>;
};

export const ManuscriptSectionActionsMenu = ({
  section,
  sections,
  figures,
  onChanged,
  onDelete,
  onDuplicate,
}: ManuscriptSectionActionsMenuProps) => {
  const { enqueueErrorSnackBar } = useSnackBar();
  const { enqueueDialog } = useDialogManager();
  const showDeleted = useDeletedSnackBar();
  const { updateSection, moveSection, canMoveUp, canMoveDown } =
    useManuscriptSectionChanges({ section, sections, figures, onChanged });
  const level = section.level ?? 1;

  const deleteSection = () =>
    void onDelete()
      .then(() =>
        showDeleted(
          'manuscriptSection',
          [section.id],
          `Deleted ${section.name ?? 'the section'}`,
        ),
      )
      .catch(() =>
        enqueueErrorSnackBar({ message: 'Could not delete section' }),
      );

  return (
    <ResearchMenu
      title="Section actions"
      isIconOnly
      Icon={IconDotsVertical}
      items={[
        {
          id: 'up',
          title: 'Move section up',
          disabled: !canMoveUp,
          onSelect: () => moveSection(-1),
        },
        {
          id: 'down',
          title: 'Move section down',
          disabled: !canMoveDown,
          onSelect: () => moveSection(1),
        },
        {
          id: 'promote',
          title: 'Promote heading',
          hint: 'One level higher',
          disabled: level <= 1,
          startsGroup: true,
          onSelect: () => void updateSection({ level: Math.max(1, level - 1) }),
        },
        {
          id: 'demote',
          title: 'Demote heading',
          hint: 'One level lower',
          disabled: level >= 6,
          onSelect: () => void updateSection({ level: Math.min(6, level + 1) }),
        },
        {
          id: 'duplicate',
          title: 'Duplicate section',
          startsGroup: true,
          onSelect: () =>
            void onDuplicate().catch(() =>
              enqueueErrorSnackBar({ message: 'Could not duplicate section' }),
            ),
        },
        {
          id: 'delete',
          title: 'Delete section',
          isDanger: true,
          onSelect: () =>
            enqueueDialog({
              title: 'Delete section?',
              message: `Delete ${section.name ?? 'this section'}? ${figures.some((figure) => figure.sectionId === section.id) ? 'Assets assigned to it will remain in the manuscript.' : ''}`,
              buttons: [
                { title: 'Cancel' },
                {
                  title: 'Delete',
                  accent: 'danger',
                  role: 'confirm',
                  onClick: deleteSection,
                },
              ],
            }),
        },
      ]}
    />
  );
};
