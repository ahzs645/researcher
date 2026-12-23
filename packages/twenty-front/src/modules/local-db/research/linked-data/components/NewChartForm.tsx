import { useEffect, useMemo, useState } from 'react';
import { Button } from 'twenty-ui/input';

import {
  deriveFigureNameFromCaption,
  uniqueFigureKey,
} from '@/local-db/research/components/composer/manuscriptFigurePanelUtils';
import { ManuscriptHistoryFigurePreview } from '@/local-db/research/components/composer/history/ManuscriptHistoryFigurePreview';
import { announceRecordChanges } from '@/local-db/research/announceRecordChanges';
import { loadLinkedDataTools } from '@/local-db/research/linked-data/chartTools';
import { ColumnSelect } from '@/local-db/research/linked-data/components/ColumnSelect';
import {
  StyledDataCheckbox,
  StyledDataField,
  StyledDataFields,
  StyledDataHint,
  StyledDataInput,
  StyledDataProblem,
  StyledDataRow,
  StyledDataSelect,
  StyledDataStack,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { type LinkedDataset } from '@/local-db/research/linked-data/namedValues';
import {
  type NewChart,
  type NewChartChoice,
  newLinkedChart,
} from '@/local-db/research/linked-data/newLinkedChart';
import { useCreateOneRecord } from '@/object-record/hooks/useCreateOneRecord';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

type NewChartFormProps = {
  dataset: LinkedDataset;
  columns: string[];
  onClose: () => void;
};

const VIEWS: Record<NewChartChoice['view'], string> = {
  scatter: 'Points',
  line: 'Line',
  bar: 'Bars',
};

// Draws a new chart of a dataset, linked to it from the start.
export const NewChartForm = ({
  dataset,
  columns,
  onClose,
}: NewChartFormProps) => {
  const { manuscriptId, figures, chartStyle } = usePaperData();
  const { createOneRecord } = useCreateOneRecord({
    objectNameSingular: 'figure',
  });
  const { enqueueErrorSnackBar, enqueueSuccessSnackBar } = useSnackBar();
  const [choice, setChoice] = useState<NewChartChoice>({
    view: 'scatter',
    x: '',
    y: '',
    yError: '',
    groupBy: '',
    hasFit: false,
  });
  const [caption, setCaption] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [drawn, setDrawn] = useState<
    { chart: NewChart } | { problem: string } | null
  >(null);

  useEffect(() => {
    let isActive = true;
    void loadLinkedDataTools()
      .then((tools) => newLinkedChart(dataset, choice, tools))
      .catch(() => ({ problem: 'The chart could not be drawn.' }))
      .then((next) => {
        if (isActive) setDrawn(next);
      });
    return () => {
      isActive = false;
    };
  }, [choice, dataset]);

  const chart = drawn !== null && 'chart' in drawn ? drawn.chart : null;
  const preview = useMemo(
    () => ({
      id: 'new-chart',
      name: 'The new chart',
      imageSource: 'DIAGRAM',
      diagramSource: chart?.diagramSource,
    }),
    [chart],
  );
  const change = (values: Partial<NewChartChoice>) =>
    setChoice({ ...choice, ...values });

  const add = async () => {
    if (chart === null) return;
    setIsSaving(true);
    try {
      const refKey = uniqueFigureKey(
        caption || `fig-${dataset.name ?? 'data'}`,
        figures.map((figure) => figure.refKey),
        `chart-${Date.now()}`,
      );
      const created = await createOneRecord({
        name: deriveFigureNameFromCaption(caption) || 'Untitled figure',
        manuscriptId,
        assetKind: 'FIGURE',
        placement: 'MAIN',
        refKey,
        caption: caption.trim(),
        imageUrl: '',
        imageSource: 'DIAGRAM',
        diagramSource: chart.diagramSource,
        dataLinks: chart.dataLinks,
        orderIndex: figures.length,
      });
      announceRecordChanges([{ objectName: 'figure', id: created.id }]);
      enqueueSuccessSnackBar({
        message: `Chart added as #${refKey}. Style it under Assets.`,
      });
      onClose();
    } catch {
      enqueueErrorSnackBar({ message: 'Could not add the chart' });
      setIsSaving(false);
    }
  };

  return (
    <StyledDataStack>
      <StyledDataFields>
        <StyledDataField>
          Drawn as
          <StyledDataSelect
            value={choice.view}
            onChange={(event) =>
              change({ view: event.target.value as NewChartChoice['view'] })
            }
          >
            {Object.entries(VIEWS).map(([view, label]) => (
              <option key={view} value={view}>
                {label}
              </option>
            ))}
          </StyledDataSelect>
        </StyledDataField>
        <ColumnSelect
          label={choice.view === 'bar' ? 'Names of the bars' : 'X'}
          columns={columns}
          value={choice.x}
          onChange={(x) => change({ x })}
        />
        <ColumnSelect
          label="Y"
          columns={columns}
          value={choice.y}
          onChange={(y) => change({ y })}
        />
        <ColumnSelect
          label="Y error, either side"
          columns={columns}
          value={choice.yError}
          emptyLabel="None"
          onChange={(yError) => change({ yError })}
        />
        <ColumnSelect
          label="A series for each"
          columns={columns}
          value={choice.groupBy}
          emptyLabel="One series of all rows"
          onChange={(groupBy) => change({ groupBy })}
        />
      </StyledDataFields>
      {choice.view === 'scatter' ? (
        <StyledDataCheckbox>
          <input
            type="checkbox"
            checked={choice.hasFit}
            onChange={(event) => change({ hasFit: event.target.checked })}
          />
          Fit a straight line to each series
        </StyledDataCheckbox>
      ) : null}
      <StyledDataField>
        Caption
        <StyledDataInput
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
        />
      </StyledDataField>
      {chart !== null ? (
        <>
          <ManuscriptHistoryFigurePreview
            heading="The new chart"
            figure={preview}
            chartStyle={chartStyle}
          />
          {chart.notes.map((note) => (
            <StyledDataHint key={note}>{note}</StyledDataHint>
          ))}
        </>
      ) : drawn !== null && 'problem' in drawn ? (
        choice.x === '' || choice.y === '' ? (
          <StyledDataHint>{drawn.problem}</StyledDataHint>
        ) : (
          <StyledDataProblem role="alert">{drawn.problem}</StyledDataProblem>
        )
      ) : null}
      <StyledDataRow>
        <Button
          title={isSaving ? 'Adding…' : 'Add chart'}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={chart === null || isSaving}
          onClick={() => void add()}
        />
      </StyledDataRow>
    </StyledDataStack>
  );
};
