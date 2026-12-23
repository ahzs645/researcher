import { styled } from '@linaria/react';
import { useState } from 'react';
import { type DataSourceRecord } from 'twenty-shared/data-source';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ManuscriptHistoryFigurePreview } from '@/local-db/research/components/composer/history/ManuscriptHistoryFigurePreview';
import { FieldChangeView } from '@/local-db/research/components/composer/history/ManuscriptHistoryRecordChange';
import { canonicalJson } from '@/local-db/research/history/researchHistoryHash';
import { FIELDS_OUTSIDE_HISTORY } from '@/local-db/research/history/researchHistoryObjects';
import {
  compareField,
  type FieldChange,
} from '@/local-db/research/history/researchHistoryCompareFields';
import { isEmptyValue } from '@/local-db/research/history/researchHistoryValueDiff';
import { kindLabel } from '@/local-db/research/workspace-backup/utils/describeImport';
import { canKeepBoth } from '@/local-db/research/workspace-archive/workspaceMergeActions';
import {
  type MergeChoice,
  type MergeEntry,
} from '@/local-db/research/workspace-archive/workspaceMergePlan';

type BothVersions = { mine?: DataSourceRecord; theirs?: DataSourceRecord };

type ImportConflictCardProps = {
  entry: MergeEntry;
  paperTitle?: string;
  choice: MergeChoice | undefined;
  isDisabled: boolean;
  onChoose: (choice: MergeChoice) => void;
  loadVersions: (entry: MergeEntry) => Promise<BothVersions>;
};

type Comparison =
  | { status: 'CLOSED' | 'LOADING' | 'FAILED' }
  | { status: 'READY'; versions: BothVersions; fields: FieldChange[] };

const FIELDS_NOT_SHOWN = new Set<string>([
  ...FIELDS_OUTSIDE_HISTORY,
  'id',
  'createdAt',
  'createdBy',
  'searchVector',
]);

const StyledCard = styled.fieldset`
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  margin: 0;
  min-width: 0;
  padding: ${themeCssVariables.spacing[3]};

  & > legend {
    color: ${themeCssVariables.font.color.primary};
    font-size: ${themeCssVariables.font.size.md};
    font-weight: ${themeCssVariables.font.weight.medium};
    overflow-wrap: anywhere;
    padding: 0 ${themeCssVariables.spacing[1]};
  }
`;

const StyledNote = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
`;

const StyledChoices = styled.div`
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-wrap: wrap;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[4]};

  & label {
    align-items: center;
    cursor: pointer;
    display: flex;
    gap: ${themeCssVariables.spacing[1]};
  }
`;

const StyledFigures = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[3]};
`;

const describeConflict = (entry: MergeEntry): string =>
  entry.mine === 'DELETED'
    ? 'You deleted this here, and it was changed in the file.'
    : entry.theirs === 'DELETED'
      ? 'You changed this here, and it was deleted in the file.'
      : entry.hasNoSharedVersion === true
        ? 'The two versions differ, and no earlier version tells which one is newer.'
        : 'Changed both here and in the file.';

const choicesFor = (
  entry: MergeEntry,
): { value: MergeChoice; label: string }[] => [
  {
    value: 'MINE',
    label: entry.mine === 'DELETED' ? 'Keep it deleted' : 'Keep mine',
  },
  {
    value: 'THEIRS',
    label:
      entry.theirs === 'DELETED' ? 'Delete it here too' : 'Take the file’s',
  },
  ...(canKeepBoth(entry)
    ? [
        {
          value: 'BOTH' as const,
          label:
            entry.objectName === 'manuscript'
              ? 'Keep both, as two papers'
              : 'Keep both',
        },
      ]
    : []),
];

const compareVersions = (
  objectName: string,
  { mine, theirs }: BothVersions,
): FieldChange[] =>
  mine === undefined || theirs === undefined
    ? []
    : [...new Set([...Object.keys(mine), ...Object.keys(theirs)])]
        .filter((fieldName) => {
          const [first, second] = [mine[fieldName], theirs[fieldName]];
          return (
            !FIELDS_NOT_SHOWN.has(fieldName) &&
            !(isEmptyValue(first) && isEmptyValue(second)) &&
            canonicalJson(first ?? null) !== canonicalJson(second ?? null)
          );
        })
        .map((fieldName) =>
          compareField(
            objectName,
            fieldName,
            mine[fieldName],
            theirs[fieldName],
            new Map(),
          ),
        );

export const ImportConflictCard = ({
  entry,
  paperTitle,
  choice,
  isDisabled,
  onChoose,
  loadVersions,
}: ImportConflictCardProps) => {
  const [comparison, setComparison] = useState<Comparison>({
    status: 'CLOSED',
  });

  const compare = async () => {
    setComparison({ status: 'LOADING' });
    try {
      const versions = await loadVersions(entry);
      setComparison({
        status: 'READY',
        versions,
        fields: compareVersions(entry.objectName, versions),
      });
    } catch {
      setComparison({ status: 'FAILED' });
    }
  };

  return (
    <StyledCard disabled={isDisabled}>
      <legend>{entry.label}</legend>
      <StyledNote>
        {kindLabel(entry.objectName)}
        {paperTitle !== undefined && entry.objectName !== 'manuscript'
          ? ` in “${paperTitle}”`
          : ''}
        . {describeConflict(entry)}
      </StyledNote>
      <StyledChoices>
        {choicesFor(entry).map(({ value, label }) => (
          <label key={value}>
            <input
              type="radio"
              name={entry.key}
              checked={choice === value}
              onChange={() => onChoose(value)}
            />
            {label}
          </label>
        ))}
      </StyledChoices>
      {comparison.status === 'READY' ? (
        <>
          <StyledNote>
            Struck through is only here, highlighted is only in the file.
          </StyledNote>
          {entry.objectName === 'figure' ? (
            <StyledFigures>
              <ManuscriptHistoryFigurePreview
                heading="Here"
                figure={comparison.versions.mine}
                chartStyle={null}
              />
              <ManuscriptHistoryFigurePreview
                heading="In the file"
                figure={comparison.versions.theirs}
                chartStyle={null}
              />
            </StyledFigures>
          ) : null}
          {comparison.fields.map((field) => (
            <FieldChangeView key={field.field} field={field} />
          ))}
        </>
      ) : canKeepBoth(entry) ? (
        <div>
          <Button
            title={
              comparison.status === 'LOADING'
                ? 'Comparing…'
                : 'Show differences'
            }
            variant="tertiary"
            size="small"
            disabled={comparison.status === 'LOADING'}
            onClick={() => void compare()}
          />
        </div>
      ) : null}
      {comparison.status === 'FAILED' ? (
        <StyledNote role="alert">
          The two versions could not be compared.
        </StyledNote>
      ) : null}
    </StyledCard>
  );
};
