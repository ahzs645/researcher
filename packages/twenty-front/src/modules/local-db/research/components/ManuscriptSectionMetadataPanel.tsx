import { styled } from '@linaria/react';
import { isDefined } from 'twenty-shared/utils';
import { Button, type SelectOption } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { useDeletedSnackBar } from '@/local-db/research/components/composer/hooks/useDeletedSnackBar';
import { useHeldRecord } from '@/local-db/research/components/composer/hooks/useHeldRecord';
import { useSavedInput } from '@/local-db/research/components/composer/hooks/useSavedInput';
import {
  type FigureLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';
import { Select } from '@/ui/input/components/Select';

type ManuscriptSectionMetadataPanelProps = {
  section: SectionLike;
  sections: SectionLike[];
  figures: FigureLike[];
  onChanged: () => void;
  onDelete: () => Promise<void>;
  onDuplicate: () => Promise<void>;
};

const SECTION_TYPE_OPTIONS: SelectOption<string>[] = [
  { value: 'TITLE_PAGE', label: 'Title page' },
  { value: 'ABSTRACT', label: 'Abstract' },
  { value: 'KEYWORDS', label: 'Keywords' },
  { value: 'INTRODUCTION', label: 'Introduction' },
  { value: 'BACKGROUND', label: 'Background / related work' },
  { value: 'METHODS', label: 'Methods' },
  { value: 'RESULTS', label: 'Results' },
  { value: 'DISCUSSION', label: 'Discussion' },
  { value: 'CONCLUSION', label: 'Conclusion' },
  { value: 'ACKNOWLEDGMENTS', label: 'Acknowledgments' },
  { value: 'FUNDING', label: 'Funding statement' },
  { value: 'AUTHOR_CONTRIBUTIONS', label: 'Author contributions' },
  { value: 'CONFLICTS', label: 'Conflicts of interest' },
  { value: 'DATA_AVAILABILITY', label: 'Data availability' },
  { value: 'ETHICS', label: 'Ethics statement' },
  { value: 'REFERENCES', label: 'References' },
  { value: 'SUPPLEMENT', label: 'Supplementary material' },
  { value: 'APPENDIX', label: 'Appendix' },
  { value: 'OTHER', label: 'Other' },
];

const PLACEMENT_OPTIONS: SelectOption<string>[] = [
  { value: 'FRONT_MATTER', label: 'Front matter' },
  { value: 'MAIN', label: 'Main text' },
  { value: 'BACK_MATTER', label: 'Back matter' },
  { value: 'SUPPLEMENT', label: 'Supplement' },
];

const STATUS_OPTIONS: SelectOption<string>[] = [
  { value: 'NOT_STARTED', label: 'Not started' },
  { value: 'DRAFTING', label: 'Drafting' },
  { value: 'IN_REVIEW', label: 'In review' },
  { value: 'FINAL', label: 'Final' },
];

const StyledPanel = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  padding: ${themeCssVariables.spacing[3]};
`;

const StyledGrid = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  grid-template-columns: repeat(2, minmax(0, 1fr));

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
  }
`;

const StyledField = styled.label`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.xs};
  gap: ${themeCssVariables.spacing[1]};
`;

const StyledInput = styled.input`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  font: inherit;
  min-height: 32px;
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
`;

const StyledActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledCheckbox = styled.label`
  align-items: center;
  color: ${themeCssVariables.font.color.secondary};
  display: inline-flex;
  font-size: ${themeCssVariables.font.size.xs};
  gap: ${themeCssVariables.spacing[1]};
`;

export const ManuscriptSectionMetadataPanel = ({
  section,
  sections,
  figures,
  onChanged,
  onDelete,
  onDuplicate,
}: ManuscriptSectionMetadataPanelProps) => {
  const { updateOneRecord } = useUpdateOneRecord();
  const { enqueueErrorSnackBar } = useSnackBar();
  const { enqueueDialog } = useDialogManager();
  const showDeleted = useDeletedSnackBar();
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

  useHeldRecord('manuscriptSection', {
    id: section.id,
    name: section.name,
  });
  const title = useSavedInput({
    source: `section:${section.id}:name`,
    initialValue: section.name ?? '',
    onSave: (value) => updateSection({ name: value.trim() }),
  });
  const wordLimit = useSavedInput({
    source: `section:${section.id}:wordLimit`,
    initialValue: String(section.wordLimit ?? ''),
    onSave: (value) =>
      updateSection({ wordLimit: value === '' ? null : Number(value) }),
  });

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

  return (
    <StyledPanel>
      <StyledGrid>
        <StyledField>
          Section title
          <StyledInput
            aria-label="Section title"
            value={title.value}
            onChange={title.onChange}
            onBlur={title.onBlur}
          />
        </StyledField>
        <StyledField>
          Word limit
          <StyledInput
            aria-label="Section word limit"
            type="number"
            min={0}
            value={wordLimit.value}
            onChange={wordLimit.onChange}
            onBlur={wordLimit.onBlur}
          />
        </StyledField>
        <Select
          dropdownId={`section-type-${section.id}`}
          label="Section type"
          fullWidth
          options={SECTION_TYPE_OPTIONS}
          value={section.sectionType ?? 'OTHER'}
          onChange={(sectionType) => void updateSection({ sectionType })}
        />
        <Select
          dropdownId={`section-placement-${section.id}`}
          label="Document placement"
          fullWidth
          options={PLACEMENT_OPTIONS}
          value={section.placement ?? 'MAIN'}
          onChange={changePlacement}
        />
        <Select
          dropdownId={`section-status-${section.id}`}
          label="Draft status"
          fullWidth
          options={STATUS_OPTIONS}
          value={section.status ?? 'NOT_STARTED'}
          onChange={(status) => void updateSection({ status })}
        />
      </StyledGrid>
      <StyledActions>
        <Button
          title="Move section up"
          variant="secondary"
          size="small"
          disabled={peerIndex <= 0}
          onClick={() => moveSection(-1)}
        />
        <Button
          title="Move section down"
          variant="secondary"
          size="small"
          disabled={peerIndex < 0 || peerIndex === peers.length - 1}
          onClick={() => moveSection(1)}
        />
        <Button
          title="Promote heading"
          variant="secondary"
          size="small"
          disabled={(section.level ?? 1) <= 1}
          onClick={() =>
            void updateSection({ level: Math.max(1, (section.level ?? 1) - 1) })
          }
        />
        <Button
          title="Demote heading"
          variant="secondary"
          size="small"
          disabled={(section.level ?? 1) >= 6}
          onClick={() =>
            void updateSection({ level: Math.min(6, (section.level ?? 1) + 1) })
          }
        />
        <Button
          title="Duplicate section"
          variant="secondary"
          size="small"
          onClick={() =>
            void onDuplicate().catch(() =>
              enqueueErrorSnackBar({ message: 'Could not duplicate section' }),
            )
          }
        />
        <Button
          title="Delete section"
          variant="secondary"
          size="small"
          onClick={() =>
            enqueueDialog({
              title: 'Delete section?',
              message: `Delete ${section.name ?? 'this section'}? ${figures.some((figure) => figure.sectionId === section.id) ? 'Assets assigned to it will remain in the manuscript.' : ''}`,
              buttons: [
                { title: 'Cancel' },
                {
                  title: 'Delete',
                  accent: 'danger',
                  role: 'confirm',
                  onClick: () =>
                    void onDelete()
                      .then(() =>
                        showDeleted(
                          'manuscriptSection',
                          [section.id],
                          `Deleted ${section.name ?? 'the section'}`,
                        ),
                      )
                      .catch(() =>
                        enqueueErrorSnackBar({
                          message: 'Could not delete section',
                        }),
                      ),
                },
              ],
            })
          }
        />
        <StyledCheckbox>
          <input
            type="checkbox"
            aria-label="Include section in export"
            checked={section.includeInExport !== false}
            onChange={(event) =>
              void updateSection({ includeInExport: event.target.checked })
            }
          />
          Include in export
        </StyledCheckbox>
      </StyledActions>
    </StyledPanel>
  );
};
