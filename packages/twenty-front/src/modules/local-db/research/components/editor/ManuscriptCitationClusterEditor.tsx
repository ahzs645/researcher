import { styled } from '@linaria/react';
import { useState } from 'react';
import { IconArrowDown, IconArrowUp } from 'twenty-ui/display';
import { Button, LightIconButton } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  StyledResearchField,
  StyledResearchInput,
} from '@/local-db/research/components/interface/ResearchFields';
import { ManuscriptReferencePicker } from '@/local-db/research/components/editor/ManuscriptEditorPickers';
import { isNarrativeCluster } from '@/local-db/research/manuscript/manuscriptCitationTokens';
import {
  citationClusterFromProp,
  citationClusterToProp,
  type CitationClusterItem,
} from '@/local-db/research/manuscript/manuscriptEditorContent';

type ManuscriptCitationClusterEditorProps = {
  citationKey: string;
  onRemove: () => void;
  onSave: (citationKey: string) => void;
};

const StyledEditor = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  width: min(520px, calc(100vw - 48px));
`;

const StyledItem = styled.fieldset`
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  margin: 0;
  padding: ${themeCssVariables.spacing[2]};
`;

const StyledItemHeader = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[1]};
`;

const StyledKey = styled.strong`
  color: ${themeCssVariables.font.color.primary};
  flex: 1;
  font-size: ${themeCssVariables.font.size.sm};
`;

const StyledFields = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  grid-template-columns: repeat(3, minmax(0, 1fr));

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
`;

const StyledCheckbox = styled.label`
  align-items: center;
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  font-size: ${themeCssVariables.font.size.xs};
  gap: ${themeCssVariables.spacing[1]};
`;

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

export const ManuscriptCitationClusterEditor = ({
  citationKey,
  onRemove,
  onSave,
}: ManuscriptCitationClusterEditorProps) => {
  const [items, setItems] = useState(() =>
    citationClusterFromProp(citationKey),
  );

  const [isAdding, setIsAdding] = useState(false);

  const updateItem = (
    index: number,
    update: (item: CitationClusterItem) => CitationClusterItem,
  ) =>
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? update(item) : item,
      ),
    );

  const moveItem = (index: number, direction: -1 | 1) => {
    setItems((current) => {
      const destination = index + direction;
      if (destination < 0 || destination >= current.length) return current;
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(destination, 0, item);
      return next;
    });
  };

  const canBeNarrative = isNarrativeCluster(
    items.map((item) => ({ ...item, isNarrative: true })),
  );

  return (
    <StyledEditor aria-label="Citation cluster editor">
      {items.map((item, index) => (
        <StyledItem key={`${item.citationKey}-${index}`}>
          <StyledItemHeader>
            <StyledKey>@{item.citationKey}</StyledKey>
            <LightIconButton
              Icon={IconArrowUp}
              aria-label={`Move ${item.citationKey} up`}
              title="Move up"
              disabled={index === 0}
              onClick={() => moveItem(index, -1)}
            />
            <LightIconButton
              Icon={IconArrowDown}
              aria-label={`Move ${item.citationKey} down`}
              title="Move down"
              disabled={index === items.length - 1}
              onClick={() => moveItem(index, 1)}
            />
            <Button
              title="Remove source"
              variant="tertiary"
              size="small"
              onClick={() =>
                setItems((current) =>
                  current.filter(
                    (_candidate, itemIndex) => itemIndex !== index,
                  ),
                )
              }
            />
          </StyledItemHeader>
          <StyledFields>
            {(
              [
                ['prefix', 'Prefix', 'e.g. see'],
                ['locator', 'Locator', 'e.g. p. 42'],
                ['suffix', 'Suffix', 'e.g. emphasis added'],
              ] as const
            ).map(([field, label, placeholder]) => (
              <StyledResearchField key={field}>
                {label}
                <StyledResearchInput
                  value={item[field]}
                  placeholder={placeholder}
                  onChange={(event) =>
                    updateItem(index, (current) => ({
                      ...current,
                      [field]: event.target.value,
                    }))
                  }
                />
              </StyledResearchField>
            ))}
          </StyledFields>
          <StyledCheckbox>
            <input
              type="checkbox"
              checked={item.suppressAuthor}
              onChange={(event) =>
                updateItem(index, (current) => ({
                  ...current,
                  suppressAuthor: event.target.checked,
                }))
              }
            />
            Suppress author
          </StyledCheckbox>
        </StyledItem>
      ))}
      {canBeNarrative ? (
        <StyledCheckbox>
          <input
            type="checkbox"
            checked={items[0].isNarrative === true}
            onChange={(event) =>
              updateItem(0, (current) => ({
                ...current,
                isNarrative: event.target.checked,
              }))
            }
          />
          Part of the sentence, as in “Smith et al. (2020) showed”
        </StyledCheckbox>
      ) : null}
      {isAdding ? (
        <ManuscriptReferencePicker
          onSelect={(nextCitationKey) => {
            setIsAdding(false);
            setItems((current) =>
              current.some((item) => item.citationKey === nextCitationKey)
                ? current
                : [
                    ...current,
                    {
                      citationKey: nextCitationKey,
                      locator: '',
                      prefix: '',
                      suffix: '',
                      suppressAuthor: false,
                    },
                  ],
            );
          }}
        />
      ) : null}
      <StyledActions>
        <Button
          title="Save citation"
          variant="primary"
          accent="blue"
          size="medium"
          disabled={items.length === 0}
          onClick={() => onSave(citationClusterToProp(items))}
        />
        <Button
          title={isAdding ? 'Cancel adding' : 'Add another source'}
          variant="secondary"
          size="medium"
          onClick={() => setIsAdding(!isAdding)}
        />
        <Button
          title="Remove citation"
          variant="secondary"
          accent="danger"
          size="medium"
          onClick={onRemove}
        />
      </StyledActions>
    </StyledEditor>
  );
};
