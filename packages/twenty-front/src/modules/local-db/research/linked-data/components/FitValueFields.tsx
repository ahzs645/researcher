import { useMemo } from 'react';

import {
  figureKeyOf,
  readChartPanels,
  seriesLabel,
} from '@/local-db/research/linked-data/chartSeries';
import {
  StyledDataField,
  StyledDataFields,
  StyledDataHint,
  StyledDataSelect,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import {
  FIT_QUANTITIES,
  FIT_QUANTITY_LABELS,
  type FitQuantity,
  type NamedValueSource,
} from '@/local-db/research/linked-data/namedValueTypes';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

type FitSource = Extract<NamedValueSource, { kind: 'FIT' }>;

type FitValueFieldsProps = {
  source: FitSource;
  onChange: (source: FitSource) => void;
};

const panelName = (index: number, count: number): string =>
  count === 1 ? '' : `(${String.fromCharCode(97 + (index % 26))}) `;

const listFittedSeries = (figures: FigureLike[]) =>
  figures.flatMap((figure) => {
    const panels = readChartPanels(figure.diagramSource) ?? [];
    return panels.flatMap((panel, panelIndex) =>
      (panel?.series ?? []).flatMap((series, index) =>
        series.fit === undefined
          ? []
          : [
              {
                id: `${figureKeyOf(figure)}|${panelIndex}|${index}`,
                label: `#${figureKeyOf(figure)} ${panelName(panelIndex, panels.length)}${seriesLabel(series, index)}`,
                address: {
                  figureKey: figureKeyOf(figure),
                  panel: panelIndex,
                  series: index,
                  seriesName: series.name ?? '',
                },
              },
            ],
      ),
    );
  });

export const FitValueFields = ({ source, onChange }: FitValueFieldsProps) => {
  const { figures } = usePaperData();
  const fitted = useMemo(() => listFittedSeries(figures), [figures]);
  const chosen = `${source.figureKey}|${source.panel}|${source.series}`;

  return (
    <>
      <StyledDataFields>
        <StyledDataField>
          Fitted line
          <StyledDataSelect
            value={fitted.some(({ id }) => id === chosen) ? chosen : ''}
            onChange={(event) => {
              const series = fitted.find(({ id }) => id === event.target.value);
              if (series === undefined) return;
              onChange({ ...source, ...series.address });
            }}
          >
            <option value="">Choose a line…</option>
            {fitted.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </StyledDataSelect>
        </StyledDataField>
        <StyledDataField>
          Which number
          <StyledDataSelect
            value={source.quantity}
            onChange={(event) =>
              onChange({
                ...source,
                quantity: event.target.value as FitQuantity,
              })
            }
          >
            {FIT_QUANTITIES.map((quantity) => (
              <option key={quantity} value={quantity}>
                {FIT_QUANTITY_LABELS[quantity]}
              </option>
            ))}
          </StyledDataSelect>
        </StyledDataField>
      </StyledDataFields>
      <StyledDataHint>
        {fitted.length === 0
          ? 'No chart of this paper has a fitted line. Turn one on in the chart under Assets.'
          : 'The number the chart itself prints. The line and its options are set in the chart.'}
      </StyledDataHint>
    </>
  );
};
