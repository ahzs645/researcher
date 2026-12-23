import { styled } from '@linaria/react';
import { useMemo, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { StyledResearchInput } from '@/local-db/research/components/interface/ResearchFields';
import {
  manuscriptReferenceKey,
  useManuscriptEditorContext,
} from '@/local-db/research/components/editor/ManuscriptEditorContext';
import {
  StyledPickerItem,
  StyledPickerItemMeta,
} from '@/local-db/research/components/editor/manuscriptPickerStyles';
import { ManuscriptSectionReferenceList } from '@/local-db/research/components/editor/ManuscriptSectionReferenceList';
import { type ReferenceLike } from '@/local-db/research/manuscript/manuscriptTypes';

export const StyledPickerSearch = StyledResearchInput;

export const StyledPickerList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
  max-height: 240px;
  overflow-y: auto;
`;

const referenceSearchText = (reference: ReferenceLike): string =>
  [manuscriptReferenceKey(reference), reference.authors, reference.name]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLocaleLowerCase();

type ManuscriptReferencePickerProps = {
  onRemove?: () => void;
  onSelect: (citationKey: string) => void;
};

export const ManuscriptReferencePicker = ({
  onRemove,
  onSelect,
}: ManuscriptReferencePickerProps) => {
  const { references } = useManuscriptEditorContext();
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return normalized.length === 0
      ? references
      : references.filter((reference) =>
          referenceSearchText(reference).includes(normalized),
        );
  }, [query, references]);

  return (
    <>
      <StyledPickerSearch
        autoFocus
        aria-label="Search references"
        placeholder="Search key, author, or title"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <StyledPickerList>
        {filtered.map((reference) => {
          const key = manuscriptReferenceKey(reference);
          return (
            <StyledPickerItem key={reference.id} onClick={() => onSelect(key)}>
              {reference.name ?? key}
              <StyledPickerItemMeta>
                {key}
                {reference.authors ? ` · ${reference.authors}` : ''}
              </StyledPickerItemMeta>
            </StyledPickerItem>
          );
        })}
      </StyledPickerList>
      {onRemove === undefined ? null : (
        <Button
          title="Remove citation"
          variant="secondary"
          size="medium"
          onClick={onRemove}
        />
      )}
    </>
  );
};

type ManuscriptCrossRefPickerProps = {
  // Not where the picker places a figure or table.
  showsSections?: boolean;
  onSelect: (refKey: string) => void;
};

export const ManuscriptCrossRefPicker = ({
  onSelect,
  showsSections = false,
}: ManuscriptCrossRefPickerProps) => {
  const { figures } = useManuscriptEditorContext();
  return (
    <StyledPickerList>
      {figures.map((figure) => {
        const key = figure.refKey?.trim() || figure.id;
        return (
          <StyledPickerItem key={figure.id} onClick={() => onSelect(key)}>
            {figure.crossRefLabel}
            <StyledPickerItemMeta>
              {key}
              {figure.name ? ` · ${figure.name}` : ''}
            </StyledPickerItemMeta>
          </StyledPickerItem>
        );
      })}
      {showsSections ? (
        <ManuscriptSectionReferenceList onSelect={onSelect} />
      ) : null}
    </StyledPickerList>
  );
};
