import { styled } from '@linaria/react';
import { useState } from 'react';
import { IconPlus } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchDialog } from '@/local-db/research/components/interface/ResearchDialog';
import { ResearchSelect } from '@/local-db/research/components/interface/ResearchSelect';
import {
  StyledResearchField,
  StyledResearchInput,
} from '@/local-db/research/components/interface/ResearchFields';
import {
  SUBMISSION_REQUIREMENT_CATALOG,
  type JournalSubmissionRequirement,
} from '@/local-db/research/manuscript/manuscriptSubmissionRequirements';
import { useModal } from '@/ui/layout/modal/hooks/useModal';

type ManuscriptSubmissionRequirementPickerProps = {
  journalName: string;
  usedKeys: Set<string>;
  onAdd: (requirement: JournalSubmissionRequirement) => void;
};

const StyledCheckbox = styled.label`
  align-items: center;
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
  min-height: 24px;
`;

const DIALOG_ID = 'add-submission-requirement';

const CUSTOM = '__CUSTOM__';

const slugRequirementKey = (label: string): string =>
  label
    .trim()
    .toLocaleUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

export const ManuscriptSubmissionRequirementPicker = ({
  journalName,
  usedKeys,
  onAdd,
}: ManuscriptSubmissionRequirementPickerProps) => {
  const [selectedKey, setSelectedKey] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [required, setRequired] = useState(true);
  const { openModal, closeModal } = useModal();
  const unusedCatalog = SUBMISSION_REQUIREMENT_CATALOG.filter(
    (definition) => !usedKeys.has(definition.key),
  );
  const key =
    selectedKey === CUSTOM ? slugRequirementKey(customLabel) : selectedKey;
  const add = () => {
    if (key.length === 0 || usedKeys.has(key)) return;
    onAdd({
      key,
      required,
      ...(selectedKey === CUSTOM ? { label: customLabel.trim() } : {}),
    });
    setSelectedKey('');
    setCustomLabel('');
    closeModal(DIALOG_ID);
  };

  return (
    <>
      <Button
        title="Add requirement…"
        Icon={IconPlus}
        variant="secondary"
        size="medium"
        onClick={() => openModal(DIALOG_ID)}
      />
      <ResearchDialog
        dialogId={DIALOG_ID}
        title="Add requirement"
        footer={
          <Button
            title="Add requirement"
            variant="primary"
            accent="blue"
            size="medium"
            disabled={key.length === 0 || usedKeys.has(key)}
            onClick={add}
          />
        }
      >
        <StyledResearchField>
          Requirement
          <ResearchSelect
            aria-label="Requirement to add"
            value={selectedKey}
            onChange={(event) => setSelectedKey(event.target.value)}
          >
            <option value="">Choose requirement…</option>
            {unusedCatalog.map((definition) => (
              <option key={definition.key} value={definition.key}>
                {definition.label}
              </option>
            ))}
            <option value={CUSTOM}>Custom requirement…</option>
          </ResearchSelect>
        </StyledResearchField>
        {selectedKey === CUSTOM ? (
          <StyledResearchField>
            What the journal calls it
            <StyledResearchInput
              aria-label="Custom requirement label"
              value={customLabel}
              onChange={(event) => setCustomLabel(event.target.value)}
            />
          </StyledResearchField>
        ) : null}
        <StyledCheckbox>
          <input
            type="checkbox"
            checked={required}
            onChange={(event) => setRequired(event.target.checked)}
          />
          Required
        </StyledCheckbox>
        <span>This changes the {journalName} checklist.</span>
      </ResearchDialog>
    </>
  );
};
