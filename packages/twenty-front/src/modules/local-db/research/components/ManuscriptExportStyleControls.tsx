import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  StyledResearchField,
  StyledResearchInput,
} from '@/local-db/research/components/interface/ResearchFields';
import {
  MANUSCRIPT_STYLE_CONTROL_GROUPS,
  type ManuscriptStyleControlGroup,
} from '@/local-db/research/manuscript/manuscriptExportStyleControlDefinitions';
import { ManuscriptExportTemplateField } from '@/local-db/research/components/composer/export/ManuscriptExportTemplateField';
import {
  type ManuscriptExportStyleOverrideKey,
  type ManuscriptExportStyleOverrides,
} from '@/local-db/research/manuscript/manuscriptExportStyleOverrides';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import { Select } from '@/ui/input/components/Select';

type ManuscriptExportStyleControlsProps = {
  style: JournalStyle;
  styleOverrides: ManuscriptExportStyleOverrides;
  onChange: (updates: ManuscriptExportStyleOverrides) => void;
};

const StyledSections = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[6]};
`;

const StyledSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};

  & > h3 {
    color: ${themeCssVariables.font.color.primary};
    font-size: ${themeCssVariables.font.size.md};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin: 0;
  }

  & > h3 > span {
    color: ${themeCssVariables.font.color.secondary};
    font-weight: ${themeCssVariables.font.weight.regular};
  }

  & > p {
    color: ${themeCssVariables.font.color.secondary};
    font-size: ${themeCssVariables.font.size.sm};
    margin: calc(-1 * ${themeCssVariables.spacing[2]}) 0 0;
  }
`;

const selectValue = (
  style: JournalStyle,
  field: ManuscriptExportStyleOverrideKey,
  defaultValue: string,
): string => {
  const value = style[field];
  if (field === 'headingColor') {
    if (value === '0F4761') return 'ADDIS_BLUE';
    if (value === '000000') return 'BLACK';
  }
  if (field === 'supplementStartLayout' && value === 'NEW_COVER_PAGE') {
    return 'NEW_PAGE';
  }
  if (
    field === 'supplementCoverPage' &&
    value === undefined &&
    style.supplementStartLayout === 'NEW_COVER_PAGE'
  ) {
    return 'true';
  }
  return value === null || value === undefined ? defaultValue : String(value);
};

const customizedCount = (
  group: ManuscriptStyleControlGroup,
  styleOverrides: ManuscriptExportStyleOverrides,
): number =>
  [...group.texts, ...group.selects, ...(group.files ?? [])].filter(
    (control) => styleOverrides[control.field] !== undefined,
  ).length;

export const ManuscriptExportStyleControls = ({
  style,
  styleOverrides,
  onChange,
}: ManuscriptExportStyleControlsProps) => (
  <StyledSections>
    {MANUSCRIPT_STYLE_CONTROL_GROUPS.map((group) => (
      <StyledSection key={group.id} aria-label={group.title}>
        <h3>
          {group.title}
          {customizedCount(group, styleOverrides) > 0 ? (
            <span> · {customizedCount(group, styleOverrides)} customized</span>
          ) : null}
        </h3>
        <p>{group.description}</p>
        {(group.files ?? []).map((control) => (
          <ManuscriptExportTemplateField
            key={control.id}
            control={control}
            style={style}
            onChange={onChange}
          />
        ))}
        {group.texts.map((control) => (
          <StyledResearchField key={control.id}>
            {control.label}
            <StyledResearchInput
              id={control.id}
              value={String(style[control.field] ?? control.defaultValue)}
              placeholder={control.placeholder}
              onChange={(event) =>
                onChange({
                  [control.field]: event.target.value,
                } as ManuscriptExportStyleOverrides)
              }
            />
          </StyledResearchField>
        ))}
        {group.selects
          .filter((control) => control.field !== 'citationMode')
          .map((control) => (
            <Select
              key={control.id}
              dropdownId={control.id}
              label={control.label}
              fullWidth
              options={control.options}
              value={selectValue(style, control.field, control.defaultValue)}
              onChange={(value) => {
                const parsedValue =
                  control.valueType === 'NUMBER'
                    ? Number(value)
                    : control.valueType === 'BOOLEAN'
                      ? value === 'true'
                      : value;
                onChange({
                  [control.field]: parsedValue,
                } as ManuscriptExportStyleOverrides);
              }}
            />
          ))}
      </StyledSection>
    ))}
  </StyledSections>
);
