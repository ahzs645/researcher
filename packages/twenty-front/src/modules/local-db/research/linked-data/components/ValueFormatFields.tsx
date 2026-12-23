import {
  StyledDataCheckbox,
  StyledDataField,
  StyledDataFields,
  StyledDataInput,
  StyledDataSelect,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import {
  MOST_DIGITS,
  type ThousandsSeparator,
  type ValueFormat,
} from '@/local-db/research/linked-data/valueFormat';

type ValueFormatFieldsProps = {
  format: ValueFormat;
  onChange: (format: ValueFormat) => void;
};

export const ValueFormatFields = ({
  format,
  onChange,
}: ValueFormatFieldsProps) => (
  <StyledDataFields>
    <StyledDataField>
      Rounding
      <StyledDataSelect
        value={format.rounding}
        onChange={(event) => {
          const rounding = event.target.value as ValueFormat['rounding'];
          onChange({
            ...format,
            rounding,
            digits:
              rounding === 'PLAIN'
                ? undefined
                : (format.digits ?? (rounding === 'DECIMALS' ? 2 : 3)),
          });
        }}
      >
        <option value="PLAIN">As it is</option>
        <option value="DECIMALS">Decimals</option>
        <option value="SIGNIFICANT">Significant figures</option>
      </StyledDataSelect>
    </StyledDataField>
    {format.rounding !== 'PLAIN' ? (
      <StyledDataField>
        {format.rounding === 'DECIMALS' ? 'Decimals' : 'Significant figures'}
        <StyledDataInput
          type="number"
          min={format.rounding === 'DECIMALS' ? 0 : 1}
          max={MOST_DIGITS}
          value={format.digits ?? ''}
          onChange={(event) =>
            onChange({
              ...format,
              digits:
                event.target.value === ''
                  ? undefined
                  : Number(event.target.value),
            })
          }
        />
      </StyledDataField>
    ) : null}
    <StyledDataField>
      Thousands
      <StyledDataSelect
        value={format.thousands ?? 'NONE'}
        onChange={(event) =>
          onChange({
            ...format,
            thousands: event.target.value as ThousandsSeparator,
          })
        }
      >
        <option value="NONE">1234567</option>
        <option value="COMMA">1,234,567</option>
        <option value="SPACE">1 234 567</option>
      </StyledDataSelect>
    </StyledDataField>
    <StyledDataCheckbox>
      <input
        type="checkbox"
        checked={format.percent === true}
        onChange={(event) =>
          onChange({ ...format, percent: event.target.checked })
        }
      />
      Percent (0.12 prints as 12%)
    </StyledDataCheckbox>
  </StyledDataFields>
);
