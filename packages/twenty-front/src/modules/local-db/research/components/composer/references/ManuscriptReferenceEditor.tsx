import { styled } from '@linaria/react';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchSelect } from '@/local-db/research/components/interface/ResearchSelect';
import {
  StyledResearchField,
  StyledResearchInput,
  StyledResearchTextarea,
} from '@/local-db/research/components/interface/ResearchFields';
import { useManuscriptDraft } from '@/local-db/research/components/composer/hooks/useManuscriptDraft';
import {
  referenceFormValuesWithEditedCsl,
  type ReferenceFormValues,
  validateReferenceCslJson,
} from '@/local-db/research/manuscript/manuscriptReferenceForm';

export const REFERENCE_FORM_SOURCE = 'reference-form';

type ManuscriptReferenceEditorProps = {
  initialValues: ReferenceFormValues;
  isCitationKeyGenerated?: boolean;
  onCancel: () => void;
  onSave: (values: ReferenceFormValues) => Promise<void>;
  saveTitle?: string;
};

const StyledForm = styled.form`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
`;

// Two columns in a wide place, one in a side panel or on a phone.
const StyledGrid = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
`;

const StyledTextarea = styled(StyledResearchTextarea)`
  font-family: ${themeCssVariables.code.font.family};
  font-size: ${themeCssVariables.font.size.sm};
  min-height: 120px;
`;

const StyledError = styled.span`
  color: ${themeCssVariables.font.color.danger};
  display: block;
  margin-top: ${themeCssVariables.spacing[1]};
`;

const StyledHint = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
`;

const StyledActions = styled.div`
  background: ${themeCssVariables.background.primary};
  border-top: 1px solid ${themeCssVariables.border.color.light};
  /* Stays in view at the end of its panel while the fields scroll. */
  bottom: calc(-1 * ${themeCssVariables.spacing[4]});
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
  margin: 0 calc(-1 * ${themeCssVariables.spacing[4]})
    calc(-1 * ${themeCssVariables.spacing[4]});
  padding: ${themeCssVariables.spacing[3]} ${themeCssVariables.spacing[4]};
  position: sticky;
`;

const TEXT_FIELDS: Array<{
  key: Exclude<keyof ReferenceFormValues, 'cslJson' | 'cslType'>;
  label: string;
  placeholder?: string;
}> = [
  { key: 'citationKey', label: 'Citation key' },
  { key: 'authors', label: 'Authors', placeholder: 'Family, Given; …' },
  { key: 'year', label: 'Year' },
  { key: 'name', label: 'Title/name' },
  { key: 'containerTitle', label: 'Container title' },
  { key: 'publisher', label: 'Publisher' },
  { key: 'publisherPlace', label: 'Publisher place' },
  { key: 'edition', label: 'Edition' },
  { key: 'volume', label: 'Volume' },
  { key: 'issue', label: 'Issue' },
  { key: 'pages', label: 'Pages' },
  { key: 'doi', label: 'DOI' },
  { key: 'isbn', label: 'ISBN' },
  { key: 'url', label: 'URL' },
  { key: 'accessed', label: 'Accessed date' },
  { key: 'notes', label: 'Notes' },
];

const CSL_TYPE_OPTIONS = [
  ['ARTICLE_JOURNAL', 'Journal article'],
  ['BOOK', 'Book'],
  ['CHAPTER', 'Book chapter'],
  ['PAPER_CONFERENCE', 'Conference paper'],
  ['REPORT', 'Report'],
  ['THESIS', 'Thesis'],
  ['WEBPAGE', 'Web page'],
  ['PREPRINT', 'Preprint'],
  ['DATASET', 'Dataset'],
  ['SOFTWARE', 'Software'],
  ['OTHER', 'Other'],
] as const;

export const ManuscriptReferenceEditor = ({
  initialValues,
  isCitationKeyGenerated = false,
  onCancel,
  onSave,
  saveTitle = 'Save reference',
}: ManuscriptReferenceEditorProps) => {
  const [values, setValues] = useState(initialValues);
  const [initialFormValues] = useState(initialValues);
  const [cslError, setCslError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Saving can need an answer first, such as whether to rewrite citations, so
  // this form only saves when asked to.
  useManuscriptDraft({
    source: REFERENCE_FORM_SOURCE,
    value: JSON.stringify(values),
    isDirty: JSON.stringify(values) !== JSON.stringify(initialFormValues),
  });

  const updateValue = (key: keyof ReferenceFormValues, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    if (key === 'cslJson') setCslError(null);
  };

  const save = async () => {
    const nextCslError = validateReferenceCslJson(values.cslJson);
    setCslError(nextCslError);
    if (nextCslError !== null || isSaving) return;
    const valuesToSave = referenceFormValuesWithEditedCsl(
      values,
      initialValues.cslJson,
      isCitationKeyGenerated,
    );
    setIsSaving(true);
    try {
      await onSave(valuesToSave);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <StyledForm
      onSubmit={(event) => {
        event.preventDefault();
        // What went wrong was already said where the reference is stored.
        void save().catch(() => undefined);
      }}
    >
      <StyledGrid>
        <StyledResearchField>
          Reference type
          <ResearchSelect
            value={values.cslType}
            onChange={(event) => updateValue('cslType', event.target.value)}
          >
            {CSL_TYPE_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </ResearchSelect>
        </StyledResearchField>
        {TEXT_FIELDS.map((field) => (
          <StyledResearchField key={field.key}>
            {field.label}
            <StyledResearchInput
              disabled={field.key === 'citationKey' && isCitationKeyGenerated}
              inputMode={field.key === 'year' ? 'numeric' : undefined}
              placeholder={
                field.key === 'citationKey' && isCitationKeyGenerated
                  ? 'Generated from author and year'
                  : field.placeholder
              }
              value={values[field.key]}
              type={
                field.key === 'year'
                  ? 'number'
                  : field.key === 'accessed'
                    ? 'date'
                    : undefined
              }
              onChange={(event) => updateValue(field.key, event.target.value)}
            />
            {field.key === 'citationKey' && isCitationKeyGenerated ? (
              <StyledHint>
                Generated uniquely when the reference is added.
              </StyledHint>
            ) : null}
          </StyledResearchField>
        ))}
      </StyledGrid>
      <StyledResearchField>
        CSL-JSON (advanced)
        <StyledHint>
          What a citation style reads. The fields above fill it in, so change it
          only for something they do not cover.
        </StyledHint>
        <StyledTextarea
          aria-label="CSL-JSON (advanced)"
          aria-invalid={cslError !== null}
          value={values.cslJson}
          onChange={(event) => updateValue('cslJson', event.target.value)}
        />
        {cslError === null ? null : (
          <StyledError role="alert">{cslError}</StyledError>
        )}
      </StyledResearchField>
      <StyledActions>
        <Button
          title={isSaving ? 'Saving…' : saveTitle}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={isSaving}
          type="submit"
        />
        <Button
          title="Cancel"
          variant="secondary"
          size="medium"
          type="button"
          onClick={onCancel}
        />
      </StyledActions>
    </StyledForm>
  );
};
