import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import {
  StyledExportCard,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { chartLinkStates } from '@/local-db/research/linked-data/chartLinkState';
import { figureKeyOf } from '@/local-db/research/linked-data/chartSeries';
import { DataChangePreview } from '@/local-db/research/linked-data/components/DataChangePreview';
import {
  StyledDataHint,
  StyledDataProblem,
  StyledDataRow,
  StyledDataText,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import {
  describeDataError,
  usePaperDataChange,
} from '@/local-db/research/linked-data/hooks/usePaperDataChange';
import { type DataChangeResult } from '@/local-db/research/linked-data/planDataChange';

// What no longer follows from its data, with the way to bring it up to date.
export const DataUpdateCard = () => {
  const { figures, datasets, text } = usePaperData();
  const { isAvailable, planChange, applyChange } = usePaperDataChange();
  const [result, setResult] = useState<DataChangeResult | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const staleNames = text.values
    .map(({ name }) => name)
    .filter((name) => text.states.get(name)?.status === 'STALE');
  const chartStates = figures.map((figure) => ({
    key: figureKeyOf(figure),
    states: chartLinkStates(figure, datasets),
  }));
  const outdatedKeys = chartStates
    .filter(({ states }) => states.some(({ isOutdated }) => isOutdated))
    .map(({ key }) => key);
  const editedKeys = chartStates
    .filter(({ states }) =>
      states.some(({ isEdited, isOutdated }) => isEdited && !isOutdated),
    )
    .map(({ key }) => key);

  const problems = [
    ...new Set(
      chartStates.flatMap(({ key, states }) =>
        states.flatMap(({ problem }) =>
          problem === undefined ? [] : [`#${key}: ${problem}`],
        ),
      ),
    ),
  ];

  const plan = async () => {
    setIsBusy(true);
    try {
      setResult(await planChange({ kind: 'UPDATE' }));
    } catch (error) {
      setResult({
        status: 'REFUSED',
        problems: [
          describeDataError(error, 'The changes could not be worked out.'),
        ],
      });
    } finally {
      setIsBusy(false);
    }
  };

  const update = async () => {
    if (result?.status !== 'READY') return;
    setIsBusy(true);
    // One that was refused no longer holds, so its preview goes as well.
    await applyChange(
      result.plan.records,
      'Brought charts and numbers up to date',
    );
    setIsBusy(false);
    setResult(null);
  };

  if (
    staleNames.length === 0 &&
    outdatedKeys.length === 0 &&
    editedKeys.length === 0 &&
    problems.length === 0
  ) {
    return null;
  }
  const canUpdate = staleNames.length > 0 || outdatedKeys.length > 0;
  return (
    <StyledExportCard>
      <StyledExportCardTitle>
        {canUpdate
          ? 'Out of date'
          : problems.length > 0
            ? 'Charts cut off from their data'
            : 'Edited by hand'}
      </StyledExportCardTitle>
      {outdatedKeys.length > 0 ? (
        <StyledDataText>
          Charts drawn from an earlier version of their data:{' '}
          {outdatedKeys.map((key) => `#${key}`).join(', ')}
        </StyledDataText>
      ) : null}
      {staleNames.length > 0 ? (
        <StyledDataText>
          Numbers that no longer match: {staleNames.join(', ')}
        </StyledDataText>
      ) : null}
      {problems.map((problem) => (
        <StyledDataProblem key={problem}>{problem}</StyledDataProblem>
      ))}
      {editedKeys.length > 0 ? (
        <StyledDataText>
          Charts with values typed over the linked ones:{' '}
          {editedKeys.map((key) => `#${key}`).join(', ')}. They no longer show
          what their data hold. To go back to the data, link the series again in
          the chart under Assets.
        </StyledDataText>
      ) : null}
      {result?.status === 'REFUSED'
        ? result.problems.map((problem) => (
            <StyledDataProblem key={problem} role="alert">
              {problem}
            </StyledDataProblem>
          ))
        : null}
      {result?.status === 'READY' ? (
        <>
          <DataChangePreview plan={result.plan} />
          <StyledDataRow>
            <Button
              title="Update all of these"
              variant="primary"
              accent="blue"
              size="medium"
              disabled={isBusy || result.plan.records.length === 0}
              onClick={() => void update()}
            />
            <Button
              title="Cancel"
              variant="secondary"
              size="medium"
              disabled={isBusy}
              onClick={() => setResult(null)}
            />
          </StyledDataRow>
        </>
      ) : canUpdate ? (
        <StyledDataRow>
          <Button
            title={isBusy ? 'Working it out…' : 'Show what an update changes'}
            variant="primary"
            accent="blue"
            size="medium"
            disabled={isBusy || !isAvailable}
            onClick={() => void plan()}
          />
          <StyledDataHint>Nothing is written before you agree.</StyledDataHint>
        </StyledDataRow>
      ) : null}
    </StyledExportCard>
  );
};
