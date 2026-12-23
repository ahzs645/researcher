import { styled } from '@linaria/react';
import { useMemo, useState } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { useResearchSidePanel } from '@/local-db/research/components/interface/useResearchSidePanel';
import {
  ManuscriptReferenceFormPanel,
  useLeaveReferenceForm,
} from '@/local-db/research/components/composer/references/ManuscriptReferenceFormPanel';
import { StyledResearchInput } from '@/local-db/research/components/interface/ResearchFields';
import { useDeletedSnackBar } from '@/local-db/research/components/composer/hooks/useDeletedSnackBar';
import { ManuscriptReferenceEditor } from '@/local-db/research/components/composer/references/ManuscriptReferenceEditor';
import {
  ManuscriptReferenceRow,
  missingReferenceFields,
} from '@/local-db/research/components/composer/references/ManuscriptReferenceRow';
import {
  referenceFormValuesToRecordUpdate,
  referenceToFormValues,
  type ReferenceFormValues,
  type ReferenceRecordUpdate,
} from '@/local-db/research/manuscript/manuscriptReferenceForm';
import { type ReferenceUsageByCitationKey } from '@/local-db/research/manuscript/manuscriptReferenceUsage';
import {
  type FigureLike,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

type ManuscriptReferencePanelProps = {
  figures: FigureLike[];
  onDeleteReference: (reference: ReferenceLike) => Promise<void>;
  onSelectSection: (sectionId: string) => void;
  onUpdateReference: (
    reference: ReferenceLike,
    update: ReferenceRecordUpdate,
  ) => Promise<void>;
  references: ReferenceLike[];
  sections: SectionLike[];
  usage: ReferenceUsageByCitationKey;
};

const EDIT_PANEL_ID = 'edit-reference';

type ReferenceFilter = 'all' | 'cited' | 'unused' | 'incomplete';

const REFERENCE_FILTERS: Array<{
  id: ReferenceFilter;
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'cited', label: 'Cited' },
  { id: 'unused', label: 'Unused' },
  { id: 'incomplete', label: 'Incomplete' },
];

const StyledPanel = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledControls = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledSearch = styled(StyledResearchInput)`
  flex: 1;
  min-width: min(240px, 100%);
  width: auto;
`;

const StyledFilters = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[1]};
`;

const StyledFilter = styled.button`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.pill};
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  font: inherit;
  font-size: ${themeCssVariables.font.size.xs};
  min-height: 24px;
  padding: 0 ${themeCssVariables.spacing[2]};

  &[aria-pressed='true'] {
    background: ${themeCssVariables.background.tertiary};
    border-color: ${themeCssVariables.border.color.strong};
    color: ${themeCssVariables.font.color.primary};
    font-weight: ${themeCssVariables.font.weight.medium};
  }
`;

const StyledCount = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
`;

const StyledEmpty = styled.div`
  border: 1px dashed ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.sm};
  padding: ${themeCssVariables.spacing[4]};
  text-align: center;
`;

export const referenceSearchText = (reference: ReferenceLike): string =>
  [reference.citationKey, reference.authors, reference.name, reference.year]
    .filter((value) => value !== null && value !== undefined)
    .join(' ')
    .toLowerCase();

export const ManuscriptReferencePanel = ({
  figures,
  onDeleteReference,
  onSelectSection,
  onUpdateReference,
  references,
  sections,
  usage,
}: ManuscriptReferencePanelProps) => {
  const { enqueueDialog } = useDialogManager();
  const showDeleted = useDeletedSnackBar();
  const { enqueueSuccessSnackBar, enqueueErrorSnackBar } = useSnackBar();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ReferenceFilter>('all');
  const [editingReferenceId, setEditingReferenceId] = useState<string | null>(
    null,
  );
  const { open: openPanel, close: closePanel } =
    useResearchSidePanel(EDIT_PANEL_ID);
  const leaveReferenceForm = useLeaveReferenceForm();
  const editedReference = references.find(
    ({ id }) => id === editingReferenceId,
  );
  const closeEditor = () => {
    setEditingReferenceId(null);
    closePanel();
  };
  const editReference = (referenceId: string) =>
    leaveReferenceForm(() => {
      if (referenceId === editingReferenceId) {
        closeEditor();
        return;
      }
      setEditingReferenceId(referenceId);
      openPanel();
    });
  const filteredReferences = useMemo(() => {
    const query = search.trim().toLowerCase();
    return references.filter((reference) => {
      // A search must not close a reference that is being edited.
      if (reference.id === editingReferenceId) return true;
      const key = reference.citationKey?.trim() ?? '';
      const count = usage.get(key)?.count ?? 0;
      const matchesFilter =
        filter === 'all' ||
        (filter === 'cited' && count > 0) ||
        (filter === 'unused' && count === 0) ||
        (filter === 'incomplete' &&
          missingReferenceFields(reference).length > 0);
      return (
        matchesFilter &&
        (query.length === 0 || referenceSearchText(reference).includes(query))
      );
    });
  }, [editingReferenceId, filter, references, search, usage]);

  const persistEdit = async (
    reference: ReferenceLike,
    update: ReferenceRecordUpdate,
  ) => {
    try {
      await onUpdateReference(reference, update);
      closeEditor();
      enqueueSuccessSnackBar({ message: 'Reference updated' });
    } catch {
      enqueueErrorSnackBar({ message: 'Could not update reference' });
      throw new Error('Could not update reference');
    }
  };

  const saveEdit = async (
    reference: ReferenceLike,
    values: ReferenceFormValues,
  ) => {
    const update = referenceFormValuesToRecordUpdate(values, reference);
    const oldKey = reference.citationKey?.trim() || reference.id;
    const newKey = update.citationKey?.trim() ?? '';
    if (newKey.length === 0) {
      enqueueErrorSnackBar({ message: 'Citation key cannot be empty' });
      return;
    }
    if (
      references.some(
        (candidate) =>
          candidate.id !== reference.id &&
          candidate.citationKey?.trim() === newKey,
      )
    ) {
      enqueueErrorSnackBar({
        message: `Citation key [@${newKey}] is already in use`,
      });
      return;
    }
    const citationCount = usage.get(oldKey)?.count ?? 0;
    if (oldKey !== newKey && citationCount > 0) {
      enqueueDialog({
        title: 'Rewrite cited reference key?',
        message: `Change [@${oldKey}] to [@${newKey}] and rewrite ${citationCount} citation token${citationCount === 1 ? '' : 's'} in this manuscript?`,
        buttons: [
          { title: 'Cancel' },
          {
            title: 'Rewrite and save',
            variant: 'primary',
            role: 'confirm',
            onClick: () => void persistEdit(reference, update),
          },
        ],
      });
      return;
    }
    await persistEdit(reference, update);
  };

  const deleteReference = (reference: ReferenceLike) => {
    const key = reference.citationKey?.trim() || reference.id;
    const citationCount = usage.get(key)?.count ?? 0;
    enqueueDialog({
      title: `Delete [@${key}]?`,
      message:
        citationCount > 0
          ? `Delete [@${key}]? Its ${citationCount} existing citation token${citationCount === 1 ? '' : 's'} will remain as unresolved warning${citationCount === 1 ? '' : 's'}.`
          : `Delete the unused reference [@${key}]?`,
      buttons: [
        { title: 'Cancel' },
        {
          title: 'Delete',
          accent: 'danger',
          role: 'confirm',
          onClick: () =>
            void onDeleteReference(reference)
              .then(() =>
                showDeleted('reference', [reference.id], `Deleted [@${key}]`),
              )
              .catch(() =>
                enqueueErrorSnackBar({ message: 'Could not delete reference' }),
              ),
        },
      ],
    });
  };

  return (
    <StyledPanel>
      <StyledControls>
        <StyledSearch
          aria-label="Search references"
          placeholder="Search citation key, authors, title, or year…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <StyledFilters aria-label="Filter references">
          {REFERENCE_FILTERS.map((option) => (
            <StyledFilter
              key={option.id}
              type="button"
              aria-pressed={filter === option.id}
              onClick={() => setFilter(option.id)}
            >
              {option.label}
            </StyledFilter>
          ))}
        </StyledFilters>
      </StyledControls>
      <StyledCount role="status">
        {filteredReferences.length} of {references.length} references
      </StyledCount>
      <div>
        {filteredReferences.map((reference) => {
          const isEditing = editingReferenceId === reference.id;
          return (
            <ManuscriptReferenceRow
              key={reference.id}
              reference={reference}
              usage={
                usage.get(reference.citationKey?.trim() ?? '') ?? {
                  count: 0,
                  sectionIds: [],
                }
              }
              sections={sections}
              figures={figures}
              isEditing={isEditing}
              onDelete={() => deleteReference(reference)}
              onEdit={() => editReference(reference.id)}
              onSelectSection={onSelectSection}
            />
          );
        })}
      </div>
      {filteredReferences.length === 0 ? (
        <StyledEmpty>No references match this search and filter.</StyledEmpty>
      ) : null}
      {editedReference !== undefined ? (
        <ManuscriptReferenceFormPanel
          panelId={EDIT_PANEL_ID}
          title="Edit reference"
          subject={`[@${editedReference.citationKey?.trim() || editedReference.id}]`}
          onClose={closeEditor}
        >
          <ManuscriptReferenceEditor
            key={editedReference.id}
            initialValues={referenceToFormValues(editedReference)}
            onCancel={closeEditor}
            onSave={(values) => saveEdit(editedReference, values)}
          />
        </ManuscriptReferenceFormPanel>
      ) : null}
    </StyledPanel>
  );
};
