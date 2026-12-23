import { styled } from '@linaria/react';
import { type ChangeEvent } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { useSavedInput } from '@/local-db/research/components/composer/hooks/useSavedInput';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

type ManuscriptFigureMetadataFieldsProps = {
  figure: FigureLike;
  onPersist: (values: Record<string, unknown>) => Promise<boolean>;
  onReplaceImage: (file: File) => void;
};

const StyledGrid = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  grid-column: 1 / -1;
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

const StyledFileLabel = styled.label`
  align-items: center;
  align-self: flex-end;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  display: inline-flex;
  font-size: ${themeCssVariables.font.size.xs};
  justify-content: center;
  min-height: 32px;
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
`;

export const ManuscriptFigureMetadataFields = ({
  figure,
  onPersist,
  onReplaceImage,
}: ManuscriptFigureMetadataFieldsProps) => {
  const sourceOf = (field: string) => `figure:${figure.id}:${field}`;
  const width = useSavedInput({
    source: sourceOf('widthPercent'),
    initialValue: String(figure.widthPercent ?? 100),
    onSave: (value) =>
      onPersist({
        widthPercent: Math.min(100, Math.max(10, Number(value) || 100)),
      }),
  });
  // Saved only when it was changed: an empty address here also stands for a
  // picture that was uploaded, and saving it would remove that picture.
  const imageUrl = useSavedInput({
    source: sourceOf('imageUrl'),
    initialValue: figure.imageSource === 'URL' ? (figure.imageUrl ?? '') : '',
    onSave: (value) =>
      onPersist({
        imageUrl: value.trim(),
        imageSource: value.trim().length > 0 ? 'URL' : 'NONE',
      }),
  });
  const altText = useSavedInput({
    source: sourceOf('altText'),
    initialValue: figure.altText ?? '',
    onSave: (value) => onPersist({ altText: value.trim() }),
  });
  const credit = useSavedInput({
    source: sourceOf('credit'),
    initialValue: figure.credit ?? '',
    onSave: (value) => onPersist({ credit: value.trim() }),
  });
  const replaceImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file !== undefined) onReplaceImage(file);
    event.target.value = '';
  };

  return (
    <StyledGrid>
      <StyledField>
        Image width (%)
        <StyledInput
          aria-label={`${figure.name ?? 'Figure'} width percent`}
          type="number"
          min={10}
          max={100}
          value={width.value}
          onChange={width.onChange}
          onBlur={width.onBlur}
        />
      </StyledField>
      <StyledField>
        Image URL
        <StyledInput
          aria-label={`${figure.name ?? 'Figure'} image URL`}
          value={imageUrl.value}
          onChange={imageUrl.onChange}
          onBlur={imageUrl.onBlur}
          placeholder="https://…"
        />
      </StyledField>
      <StyledField>
        Alternative text
        <StyledInput
          aria-label={`${figure.name ?? 'Figure'} alternative text`}
          value={altText.value}
          onChange={altText.onChange}
          onBlur={altText.onBlur}
        />
      </StyledField>
      <StyledField>
        Credit / license
        <StyledInput
          aria-label={`${figure.name ?? 'Figure'} credit`}
          value={credit.value}
          onChange={credit.onChange}
          onBlur={credit.onBlur}
        />
      </StyledField>
      <StyledFileLabel>
        Replace uploaded image…
        <input type="file" accept="image/*" hidden onChange={replaceImage} />
      </StyledFileLabel>
    </StyledGrid>
  );
};
