import { styled } from '@linaria/react';
import { type FormEvent, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';

type ManuscriptHistorySaveCardProps = {
  isBusy: boolean;
  isSaving: boolean;
  // Resolves to true once the note is used, so it can be cleared.
  onSave: (message: string) => Promise<boolean>;
};

const MAX_NOTE_LENGTH = 200;

const StyledForm = styled.form`
  align-items: flex-end;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledNote = styled.label`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex: 1 1 220px;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.xs};
  gap: ${themeCssVariables.spacing[1]};

  & input {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    box-sizing: border-box;
    color: ${themeCssVariables.font.color.primary};
    font: inherit;
    font-size: ${themeCssVariables.font.size.sm};
    height: 32px;
    padding: 0 ${themeCssVariables.spacing[2]};
    width: 100%;
  }
`;

export const ManuscriptHistorySaveCard = ({
  isBusy,
  isSaving,
  onSave,
}: ManuscriptHistorySaveCardProps) => {
  const [note, setNote] = useState('');

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy) return;
    if (await onSave(note.trim())) setNote('');
  };

  return (
    <StyledExportCard aria-labelledby="history-save-title">
      <StyledExportCardHeader>
        <StyledExportCardTitle id="history-save-title">
          Save this version
        </StyledExportCardTitle>
        <StyledExportCardDescription>
          A save point keeps the whole paper as it is now: text, figures, charts
          and references. The app also adds one around every import and restore,
          and at every export.
        </StyledExportCardDescription>
      </StyledExportCardHeader>
      <StyledForm onSubmit={(event) => void save(event)}>
        <StyledNote>
          Short note (optional)
          <input
            value={note}
            maxLength={MAX_NOTE_LENGTH}
            placeholder="For example: Draft sent to co-authors"
            onChange={(event) => setNote(event.target.value)}
          />
        </StyledNote>
        <Button
          type="submit"
          title={isSaving ? 'Saving…' : 'Save version'}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={isBusy}
        />
      </StyledForm>
    </StyledExportCard>
  );
};
