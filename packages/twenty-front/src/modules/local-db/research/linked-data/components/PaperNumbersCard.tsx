import { useMemo, useState } from 'react';
import { Button } from 'twenty-ui/input';

import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { NamedValueForm } from '@/local-db/research/linked-data/components/NamedValueForm';
import {
  StyledDataCode,
  StyledDataHint,
  StyledDataItem,
  StyledDataList,
  StyledDataName,
  StyledDataProblem,
  StyledDataRow,
  StyledDataSpacer,
  StyledDataText,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { ValueStateText } from '@/local-db/research/linked-data/components/ValueText';
import { usePaperDataChange } from '@/local-db/research/linked-data/hooks/usePaperDataChange';
import {
  describeValueOrigin,
  type LinkedDataset,
} from '@/local-db/research/linked-data/namedValues';
import {
  parseNamedValues,
  serializeNamedValues,
} from '@/local-db/research/linked-data/namedValueStore';
import { type NamedValue } from '@/local-db/research/linked-data/namedValueTypes';
import { listValueUses } from '@/local-db/research/linked-data/namedValueUses';
import { namedValueToken } from '@/local-db/research/paper-text/fillNamedValues';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

const NEW_NUMBER = '';

export const PaperNumbersCard = () => {
  const { manuscript, sections, figures, allDatasets, text } = usePaperData();
  const { isAvailable, saveNumber, updateField } = usePaperDataChange();
  const { enqueueDialog } = useDialogManager();
  const { enqueueSuccessSnackBar, enqueueErrorSnackBar } = useSnackBar();
  // The name of the number being edited.
  const [editedName, setEditedName] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const { values, states } = text;
  const uses = useMemo(
    () => listValueUses({ manuscript, sections, figures, values }),
    [figures, manuscript, sections, values],
  );
  const unknownNames = [...uses.keys()].filter((name) => !states.has(name));

  const save = async (value: NamedValue, previousName?: string) => {
    setIsBusy(true);
    if (await saveNumber(value, previousName)) setEditedName(null);
    setIsBusy(false);
  };

  const remove = (name: string) => {
    const places = uses.get(name) ?? [];
    enqueueDialog({
      title: `Delete the number ${name}?`,
      message:
        places.length === 0
          ? 'Nothing in the paper uses it.'
          : `It is used in ${places.join(', ')}. Those places will say that it has no value, and a submission package cannot be made until they are changed.`,
      buttons: [
        { title: 'Cancel' },
        {
          title: 'Delete',
          accent: 'danger',
          role: 'confirm',
          onClick: () =>
            void updateField('namedValues', (stored) =>
              serializeNamedValues(
                parseNamedValues(stored).filter((value) => value.name !== name),
              ),
            ),
        },
      ],
    });
  };

  const copy = async (name: string) => {
    try {
      await navigator.clipboard.writeText(namedValueToken(name));
      enqueueSuccessSnackBar({
        message: `Copied ${namedValueToken(name)}. Paste it in a text, caption or table.`,
      });
    } catch {
      enqueueErrorSnackBar({ message: 'Could not copy to clipboard' });
    }
  };

  return (
    <StyledExportCard>
      <StyledExportCardHeader>
        <StyledExportCardTitle>Numbers</StyledExportCardTitle>
        <StyledExportCardDescription>
          Each has a name the text uses. In a section, type / and choose “Number
          from your data”. In a caption or table, write its name in double
          braces.
        </StyledExportCardDescription>
      </StyledExportCardHeader>
      {unknownNames.length > 0 ? (
        <StyledDataProblem role="alert">
          The text uses {unknownNames.map(namedValueToken).join(', ')}, and
          there{' '}
          {unknownNames.length === 1
            ? 'is no number of that name.'
            : 'are no numbers of those names.'}
        </StyledDataProblem>
      ) : null}
      {values.length === 0 && editedName === null ? (
        <StyledDataText>No numbers yet.</StyledDataText>
      ) : null}
      <StyledDataList>
        {values.map((value) => {
          const { name } = value;
          const state = states.get(name);
          const places = uses.get(name) ?? [];
          if (editedName === name) {
            return (
              <li key={name}>
                <NamedValueForm
                  value={value}
                  isBusy={isBusy}
                  onSubmit={(next) => void save(next, name)}
                  onCancel={() => setEditedName(null)}
                />
              </li>
            );
          }
          return (
            <StyledDataItem key={name}>
              <StyledDataRow>
                <StyledDataCode>{name}</StyledDataCode>
                <StyledDataName>
                  <ValueStateText state={state} />
                </StyledDataName>
                <StyledDataSpacer />
                <Button
                  title="Copy"
                  ariaLabel={`Copy the name of ${name}`}
                  variant="tertiary"
                  size="small"
                  onClick={() => void copy(name)}
                />
                <Button
                  title="Edit"
                  ariaLabel={`Edit ${name}`}
                  variant="tertiary"
                  size="small"
                  disabled={!isAvailable}
                  onClick={() => setEditedName(name)}
                />
                <Button
                  title="Delete"
                  ariaLabel={`Delete ${name}`}
                  variant="tertiary"
                  size="small"
                  disabled={!isAvailable}
                  onClick={() => remove(name)}
                />
              </StyledDataRow>
              <StyledDataHint>
                {describeValueOrigin(value, allDatasets as LinkedDataset[])}{' '}
                {places.length === 0
                  ? 'Not used yet.'
                  : `Used in ${places.join(', ')}.`}
              </StyledDataHint>
              {state !== undefined && state.status !== 'READY' ? (
                <StyledDataProblem>
                  {state.status === 'STALE' ? 'Out of date. ' : ''}
                  {state.reason}
                </StyledDataProblem>
              ) : null}
            </StyledDataItem>
          );
        })}
      </StyledDataList>
      {editedName === NEW_NUMBER ? (
        <NamedValueForm
          isBusy={isBusy}
          onSubmit={(value) => void save(value)}
          onCancel={() => setEditedName(null)}
        />
      ) : (
        <StyledDataRow>
          <Button
            title="Add a number…"
            variant="secondary"
            size="medium"
            disabled={!isAvailable}
            onClick={() => setEditedName(NEW_NUMBER)}
          />
        </StyledDataRow>
      )}
    </StyledExportCard>
  );
};
