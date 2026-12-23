import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import { useManuscriptDraft } from '@/local-db/research/components/composer/hooks/useManuscriptDraft';
import { DatasetValueFields } from '@/local-db/research/linked-data/components/DatasetValueFields';
import { FitValueFields } from '@/local-db/research/linked-data/components/FitValueFields';
import {
  StyledDataCode,
  StyledDataField,
  StyledDataFields,
  StyledDataHint,
  StyledDataInput,
  StyledDataItem,
  StyledDataProblem,
  StyledDataRow,
  StyledDataSelect,
  StyledDataText,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { ValueFormatFields } from '@/local-db/research/linked-data/components/ValueFormatFields';
import { ValueStateText } from '@/local-db/research/linked-data/components/ValueText';
import { useDatasetTables } from '@/local-db/research/linked-data/hooks/useDatasetTables';
import { useNamedValuePreview } from '@/local-db/research/linked-data/hooks/useNamedValuePreview';
import {
  type NamedValue,
  type NamedValueSource,
  VALUE_NAME_RE,
} from '@/local-db/research/linked-data/namedValueTypes';
import { ARITHMETIC_FUNCTION_NAMES } from '@/local-db/research/linked-data/valueArithmetic';
import {
  PLAIN_FORMAT,
  type ValueFormat,
} from '@/local-db/research/linked-data/valueFormat';

type NamedValueFormProps = {
  // Absent for a new number.
  value?: NamedValue;
  isBusy: boolean;
  onSubmit: (value: NamedValue) => void;
  onCancel: () => void;
};

const SOURCE_LABELS: Record<NamedValueSource['kind'], string> = {
  DATASET: 'Worked out from data',
  FIT: 'From a line fitted in a chart',
  FORMULA: 'Worked out from other numbers',
  TYPED: 'Typed by hand',
};

const TWO_DECIMALS: ValueFormat = { rounding: 'DECIMALS', digits: 2 };

// "10.00 filters" is nobody's wish.
const isWholeNumber = (source: NamedValueSource): boolean =>
  (source.kind === 'DATASET' && source.statistic === 'COUNT') ||
  (source.kind === 'FIT' && source.quantity === 'N');

const emptySource = (kind: NamedValueSource['kind']): NamedValueSource => {
  switch (kind) {
    case 'DATASET':
      return { kind, datasetId: '', statistic: 'MEAN' };
    case 'FIT':
      return {
        kind,
        figureKey: '',
        quantity: 'SLOPE',
        panel: 0,
        series: 0,
        seriesName: '',
      };
    case 'FORMULA':
      return { kind, expression: '' };
    case 'TYPED':
      return { kind, text: '' };
  }
};

export const NamedValueForm = ({
  value,
  isBusy,
  onSubmit,
  onCancel,
}: NamedValueFormProps) => {
  const { text } = usePaperData();
  const [draft, setDraft] = useState<NamedValue>(
    value ?? {
      name: '',
      source: emptySource('DATASET'),
      format: TWO_DECIMALS,
    },
  );
  const [opened] = useState(() => JSON.stringify(draft));
  const { source } = draft;
  const datasets = useDatasetTables(
    source.kind === 'DATASET' ? source.datasetId : undefined,
  );
  const preview = useNamedValuePreview(draft, datasets, value?.name);

  useManuscriptDraft({
    source: 'named-value-form',
    value: JSON.stringify(draft),
    isDirty: JSON.stringify(draft) !== opened,
  });

  const setSource = (nextSource: NamedValueSource) =>
    setDraft({
      ...draft,
      source: nextSource,
      format:
        isWholeNumber(nextSource) === isWholeNumber(source)
          ? draft.format
          : isWholeNumber(nextSource)
            ? PLAIN_FORMAT
            : TWO_DECIMALS,
    });
  const name = draft.name.trim();
  const isTaken = text.values.some(
    (other) => other.name === name && other.name !== value?.name,
  );
  const nameProblem =
    name === ''
      ? null
      : !VALUE_NAME_RE.test(name)
        ? 'Start with a letter, then use letters, digits and _ only.'
        : isTaken
          ? 'Another number has this name.'
          : null;
  const needsNote = source.kind === 'TYPED' && (draft.note ?? '').trim() === '';
  const canSave =
    name !== '' &&
    nameProblem === null &&
    !needsNote &&
    preview.status === 'READY' &&
    !isBusy;

  return (
    <StyledDataItem as="div">
      <StyledDataFields>
        <StyledDataField>
          Name
          <StyledDataInput
            value={draft.name}
            placeholder="slope_all"
            spellCheck={false}
            aria-invalid={nameProblem !== null}
            onChange={(event) =>
              setDraft({ ...draft, name: event.target.value })
            }
          />
        </StyledDataField>
        <StyledDataField>
          Where it comes from
          <StyledDataSelect
            value={source.kind}
            onChange={(event) => {
              const kind = event.target.value as NamedValueSource['kind'];
              setDraft({
                ...draft,
                source: emptySource(kind),
                // "0.10" typed by hand keeps the digits it was typed with.
                format: kind === 'TYPED' ? PLAIN_FORMAT : TWO_DECIMALS,
              });
            }}
          >
            {Object.entries(SOURCE_LABELS).map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </StyledDataSelect>
        </StyledDataField>
      </StyledDataFields>
      {nameProblem !== null ? (
        <StyledDataProblem role="alert">{nameProblem}</StyledDataProblem>
      ) : null}
      {source.kind === 'DATASET' ? (
        <DatasetValueFields
          source={source}
          datasets={datasets}
          onChange={setSource}
        />
      ) : source.kind === 'FIT' ? (
        <FitValueFields source={source} onChange={setSource} />
      ) : source.kind === 'FORMULA' ? (
        <StyledDataField>
          Calculation
          <StyledDataInput
            value={source.expression}
            placeholder="100 * (slope_new - slope_old) / slope_old"
            spellCheck={false}
            onChange={(event) =>
              setSource({ kind: 'FORMULA', expression: event.target.value })
            }
          />
          <StyledDataHint>
            Use the names of other numbers with + − * / ^ and brackets, and{' '}
            {ARITHMETIC_FUNCTION_NAMES.join(', ')}. Numbers are used unrounded.
          </StyledDataHint>
        </StyledDataField>
      ) : (
        <StyledDataField>
          Number or words
          <StyledDataInput
            value={source.text}
            onChange={(event) =>
              setSource({ kind: 'TYPED', text: event.target.value })
            }
          />
        </StyledDataField>
      )}
      <ValueFormatFields
        format={draft.format}
        onChange={(format) => setDraft({ ...draft, format })}
      />
      <StyledDataField>
        {source.kind === 'TYPED' ? 'Source (needed)' : 'Note'}
        <StyledDataInput
          value={draft.note ?? ''}
          placeholder={
            source.kind === 'TYPED'
              ? 'Smith et al. (2020), Table 2'
              : 'Anything worth knowing about this number'
          }
          onChange={(event) => setDraft({ ...draft, note: event.target.value })}
        />
      </StyledDataField>
      <div role="status">
        {preview.status === 'READY' ? (
          <StyledDataText>
            Prints as{' '}
            <strong>{<ValueStateText state={preview.state} />}</strong>
            {name !== '' ? (
              <>
                {' '}
                where the text has{' '}
                <StyledDataCode>{`{{${name}}}`}</StyledDataCode>
              </>
            ) : null}
          </StyledDataText>
        ) : preview.status === 'PROBLEM' ? (
          <StyledDataProblem>{preview.problem}</StyledDataProblem>
        ) : (
          <StyledDataHint>Working it out…</StyledDataHint>
        )}
      </div>
      <StyledDataRow>
        <Button
          title={value === undefined ? 'Add number' : 'Save number'}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={!canSave}
          onClick={() => {
            if (preview.status !== 'READY') return;
            const note = draft.note?.trim();
            onSubmit({ ...preview.value, name, note: note || undefined });
          }}
        />
        <Button
          title="Cancel"
          variant="secondary"
          size="medium"
          onClick={onCancel}
        />
      </StyledDataRow>
    </StyledDataItem>
  );
};
