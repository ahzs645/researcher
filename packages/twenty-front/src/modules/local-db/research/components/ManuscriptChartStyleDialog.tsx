import { builtInStyles } from '@ahzs645/graph-kit/chart-style';
import { useStyles } from '@ahzs645/graph-kit/react/ChartEditor';
import { styled } from '@linaria/react';
import { useMemo, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchDialog } from '@/local-db/research/components/interface/ResearchDialog';
import { StyledResearchField } from '@/local-db/research/components/interface/ResearchFields';
import { ResearchSelect } from '@/local-db/research/components/interface/ResearchSelect';
import { ResearchStatus } from '@/local-db/research/components/interface/ResearchStatus';
import { useChartStyleStore } from '@/local-db/research/hooks/useChartStyleStore';
import { useReplaceChartSources } from '@/local-db/research/hooks/useReplaceChartSources';
import { type ManuscriptChart } from '@/local-db/research/manuscript/manuscriptChartLibrary';
import { restyleChart } from '@/local-db/research/manuscript/manuscriptChartRestyle';
import { type FigureStyle } from '@/local-db/research/manuscript/manuscriptFigureStyle';
import { useModal } from '@/ui/layout/modal/hooks/useModal';

type ManuscriptChartStyleDialogProps = {
  dialogId: string;
  charts: ManuscriptChart[];
  figureStyle: FigureStyle | null;
  onChanged: () => void;
  onClose: () => void;
};

const StyledChoice = styled.label`
  align-items: baseline;
  cursor: pointer;
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
  min-height: 24px;
  min-width: 0;
`;

const StyledCharts = styled.div`
  display: grid;
  flex-shrink: 0;
  gap: ${themeCssVariables.spacing[4]};
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
`;

const StyledChart = styled(StyledChoice)`
  align-content: start;
  display: grid;
  font-size: ${themeCssVariables.font.size.sm};
  grid-template-columns: auto minmax(0, 1fr);
`;

const StyledPreview = styled.span`
  /* Figures are drawn for white paper. */
  background: white;
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  box-sizing: border-box;
  grid-column: 1 / -1;
  height: 200px;
  order: -1;
  padding: ${themeCssVariables.spacing[1]};

  &[data-is-left-out] {
    opacity: 0.45;
  }

  & > svg {
    display: block;
    height: 100%;
    width: 100%;
  }
`;

const StyledReason = styled.span`
  grid-column: 2;
`;

const StyledText = styled.p`
  color: ${themeCssVariables.font.color.secondary};
  margin: 0;
`;

const chartCount = (count: number): string =>
  count === 1 ? '1 chart' : `${count} charts`;

// One look for several charts at once. Each keeps its data, limits, labels and
// notes, and can be changed on its own afterwards.
export const ManuscriptChartStyleDialog = ({
  dialogId,
  charts,
  figureStyle,
  onChanged,
  onClose,
}: ManuscriptChartStyleDialogProps) => {
  const { closeModal } = useModal();
  const { styles, names, damaged, error } = useStyles(useChartStyleStore());
  const replaceChartSources = useReplaceChartSources(onChanged);
  const [styleId, setStyleId] = useState('');
  const [usesColors, setUsesColors] = useState(true);
  const [leftOutIds, setLeftOutIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const chosen = [...builtInStyles, ...styles].find(({ id }) => id === styleId);
  const style = chosen?.style ?? null;
  const restyled = useMemo(
    () =>
      charts.map((chart) => ({
        chart,
        result: restyleChart(chart.source, style, {
          names,
          usesColors,
          figureStyle,
        }),
      })),
    [charts, figureStyle, names, style, usesColors],
  );
  const changes = restyled.flatMap(({ chart, result }) =>
    result.source === null || leftOutIds.includes(chart.id)
      ? []
      : [{ id: chart.id, before: chart.source, after: result.source }],
  );
  const damagedCount = damaged.filter(({ id }) => id !== 'names').length;

  const toggle = (id: string) =>
    setLeftOutIds((current) =>
      current.includes(id)
        ? current.filter((candidate) => candidate !== id)
        : [...current, id],
    );
  const apply = async () => {
    if (style === null) return;
    setIsSaving(true);
    const isStored = await replaceChartSources(
      changes,
      `${chartCount(changes.length)} now ${changes.length === 1 ? 'has' : 'have'} the style “${style.name}”`,
    );
    setIsSaving(false);
    if (!isStored) return;
    closeModal(dialogId);
    onClose();
  };

  return (
    <ResearchDialog
      dialogId={dialogId}
      title="Style several charts"
      size="large"
      onClose={onClose}
      footer={
        <Button
          title={
            style === null || changes.length === 0
              ? 'Apply style'
              : `Apply style to ${chartCount(changes.length)}`
          }
          variant="primary"
          accent="blue"
          size="medium"
          disabled={style === null || changes.length === 0 || isSaving}
          onClick={() => void apply()}
        />
      }
    >
      <StyledText>
        A style sets size, type, lines and colours. Data, limits, labels and
        notes stay as they are.
      </StyledText>
      <StyledResearchField>
        Style
        <ResearchSelect
          isFullWidth
          value={styleId}
          onChange={(event) => setStyleId(event.target.value)}
        >
          <option value="">Choose a style</option>
          <optgroup label="Ready-made">
            {builtInStyles.map((builtIn) => (
              <option key={builtIn.id} value={builtIn.id}>
                {builtIn.style.name}
              </option>
            ))}
          </optgroup>
          {styles.length > 0 ? (
            <optgroup label="Your own">
              {styles.map((saved) => (
                <option key={saved.id} value={saved.id}>
                  {saved.style.name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </ResearchSelect>
        <span>
          {style?.note ??
            (styles.length === 0
              ? 'To save a style of your own, open a chart and choose Style.'
              : null)}
        </span>
      </StyledResearchField>
      {error !== '' ? (
        <ResearchStatus kind="problem">{error}</ResearchStatus>
      ) : null}
      {damagedCount > 0 ? (
        <ResearchStatus kind="problem">
          {damagedCount === 1
            ? 'One saved style cannot be read.'
            : `${damagedCount} saved styles cannot be read.`}{' '}
          Open a chart and choose Style to see why.
        </ResearchStatus>
      ) : null}
      <StyledChoice>
        <input
          type="checkbox"
          checked={usesColors}
          onChange={(event) => setUsesColors(event.target.checked)}
        />
        Use its colours too
      </StyledChoice>
      <StyledCharts role="group" aria-label="Charts to style">
        {restyled.map(({ chart, result }) => {
          const isTaken =
            result.source !== null && !leftOutIds.includes(chart.id);
          return (
            <StyledChart key={chart.id}>
              <input
                type="checkbox"
                checked={isTaken}
                disabled={result.source === null}
                onChange={() => toggle(chart.id)}
              />
              <span>{chart.name}</span>
              {result.source === null ? (
                <StyledReason>
                  <ResearchStatus kind="problem">
                    This chart stays as it is. {result.reason}
                  </ResearchStatus>
                </StyledReason>
              ) : (
                // GraphKit escapes every label it draws.
                <StyledPreview
                  aria-hidden
                  data-is-left-out={isTaken ? undefined : true}
                  dangerouslySetInnerHTML={{ __html: result.svg }}
                />
              )}
            </StyledChart>
          );
        })}
      </StyledCharts>
    </ResearchDialog>
  );
};
