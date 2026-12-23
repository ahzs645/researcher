import { type ChangeEvent } from 'react';

import { ResearchFileButton } from '@/local-db/research/components/interface/ResearchFileButton';
import {
  StyledResearchField,
  StyledResearchInput,
} from '@/local-db/research/components/interface/ResearchFields';
import { useSavedInput } from '@/local-db/research/components/composer/hooks/useSavedInput';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

type ManuscriptFigureMetadataFieldsProps = {
  figure: FigureLike;
  onPersist: (values: Record<string, unknown>) => Promise<boolean>;
  onReplaceImage: (file: File) => void;
};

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
    <>
      <StyledResearchField>
        Image width (%)
        <StyledResearchInput
          aria-label={`${figure.name ?? 'Figure'} width percent`}
          type="number"
          min={10}
          max={100}
          value={width.value}
          onChange={width.onChange}
          onBlur={width.onBlur}
        />
      </StyledResearchField>
      <StyledResearchField>
        Image URL
        <StyledResearchInput
          aria-label={`${figure.name ?? 'Figure'} image URL`}
          value={imageUrl.value}
          onChange={imageUrl.onChange}
          onBlur={imageUrl.onBlur}
          placeholder="https://…"
        />
      </StyledResearchField>
      <StyledResearchField>
        Alternative text
        <StyledResearchInput
          aria-label={`${figure.name ?? 'Figure'} alternative text`}
          value={altText.value}
          onChange={altText.onChange}
          onBlur={altText.onBlur}
        />
      </StyledResearchField>
      <StyledResearchField>
        Credit / license
        <StyledResearchInput
          aria-label={`${figure.name ?? 'Figure'} credit`}
          value={credit.value}
          onChange={credit.onChange}
          onBlur={credit.onBlur}
        />
      </StyledResearchField>
      <ResearchFileButton
        title="Replace uploaded image…"
        accept="image/*"
        onChange={replaceImage}
      />
    </>
  );
};
