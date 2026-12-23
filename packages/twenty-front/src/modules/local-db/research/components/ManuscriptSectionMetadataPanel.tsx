import { styled } from '@linaria/react';
import { type SelectOption } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  StyledResearchField,
  StyledResearchInput,
} from '@/local-db/research/components/interface/ResearchFields';
import { useHeldRecord } from '@/local-db/research/components/composer/hooks/useHeldRecord';
import { useSavedInput } from '@/local-db/research/components/composer/hooks/useSavedInput';
import { useManuscriptSectionChanges } from '@/local-db/research/components/useManuscriptSectionChanges';
import {
  type FigureLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { OptionalGroupSelect } from '@/local-db/research/optional-passages/components/OptionalGroupSelect';
import { Select } from '@/ui/input/components/Select';

type ManuscriptSectionMetadataPanelProps = {
  section: SectionLike;
  sections: SectionLike[];
  figures: FigureLike[];
  onChanged: () => void;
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
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
`;

const StyledCheckbox = styled.label`
  align-items: center;
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  font-size: ${themeCssVariables.font.size.md};
  gap: ${themeCssVariables.spacing[2]};
  min-height: 24px;
`;

export const ManuscriptSectionMetadataPanel = ({
  section,
  sections,
  figures,
  onChanged,
}: ManuscriptSectionMetadataPanelProps) => {
  const { updateSection, changePlacement } = useManuscriptSectionChanges({
    section,
    sections,
    figures,
    onChanged,
  });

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

  return (
    <StyledPanel>
      <StyledResearchField>
        Section title
        <StyledResearchInput
          aria-label="Section title"
          value={title.value}
          onChange={title.onChange}
          onBlur={title.onBlur}
        />
      </StyledResearchField>
      <StyledResearchField>
        Word limit
        <StyledResearchInput
          aria-label="Section word limit"
          type="number"
          min={0}
          value={wordLimit.value}
          onChange={wordLimit.onChange}
          onBlur={wordLimit.onBlur}
        />
      </StyledResearchField>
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
      <OptionalGroupSelect
        label="Printed"
        value={section.optionalGroup}
        onChange={(optionalGroup) => void updateSection({ optionalGroup })}
      />
    </StyledPanel>
  );
};
