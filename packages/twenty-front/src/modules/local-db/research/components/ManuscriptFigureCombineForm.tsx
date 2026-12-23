import { styled } from '@linaria/react';
import { useMemo, useState } from 'react';
import { Button, type SelectOption } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { describeSaveError } from '@/local-db/data-source/saveErrors';
import { useCombinedChart } from '@/local-db/research/hooks/useCombinedChart';
import { useCombineManuscriptFigures } from '@/local-db/research/hooks/useCombineManuscriptFigures';
import { useManuscriptDiagramSvg } from '@/local-db/research/hooks/useManuscriptDiagramSvg';
import {
  type ManuscriptChart,
  manuscriptChartLibrary,
} from '@/local-db/research/manuscript/manuscriptChartLibrary';
import {
  combinedCaption,
  panelLetter,
} from '@/local-db/research/manuscript/manuscriptFigureCombine';
import { parseFigureStyle } from '@/local-db/research/manuscript/manuscriptFigureStyle';
import {
  type JournalStyle,
  type NumberedFigure,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { PaperChangedError } from '@/local-db/research/replaceCombinedFigures';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { Select } from '@/ui/input/components/Select';

type ManuscriptFigureCombineFormProps = {
  manuscriptId: string;
  figures: NumberedFigure[];
  style: JournalStyle;
  onCombined: () => void;
};

const UNDO_DURATION_IN_MS = 15_000;

const COLUMN_OPTIONS: SelectOption<number>[] = [
  { value: 2, label: 'Side by side, two in a row' },
  { value: 3, label: 'Side by side, three in a row' },
  { value: 1, label: 'One above the other' },
];

const StyledForm = styled.div`
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[3]};
  min-width: 0;
  padding: ${themeCssVariables.spacing[3]};
`;

const StyledChoice = styled.label`
  align-items: baseline;
  cursor: pointer;
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
`;

const StyledChoices = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
`;

const StyledHint = styled.p`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
  margin: 0;
`;

const StyledField = styled.label`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
`;

const StyledCaption = styled.textarea`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  font-family: inherit;
  font-size: ${themeCssVariables.font.size.sm};
  min-height: 64px;
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
  resize: vertical;
`;

const StyledPreview = styled.div`
  background: white;
  border-radius: ${themeCssVariables.border.radius.sm};
  padding: ${themeCssVariables.spacing[2]};

  & svg {
    display: block;
    height: auto;
    max-width: 100%;
  }
`;

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

export const ManuscriptFigureCombineForm = ({
  manuscriptId,
  figures,
  style,
  onCombined,
}: ManuscriptFigureCombineFormProps) => {
  const { enqueueSuccessSnackBar, enqueueErrorSnackBar } = useSnackBar();
  const combine = useCombineManuscriptFigures({
    manuscriptId,
    figures,
  });
  const [chosenIds, setChosenIds] = useState<string[]>([]);
  const [columns, setColumns] = useState(2);
  // Null while the caption follows the charts.
  const [ownCaption, setOwnCaption] = useState<string | null>(null);
  const [replacesParts, setReplacesParts] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const charts = useMemo(() => manuscriptChartLibrary(figures), [figures]);
  const chosen = useMemo(
    () =>
      chosenIds
        .map((id) => charts.find((chart) => chart.id === id))
        .filter((chart): chart is ManuscriptChart => chart !== undefined),
    [charts, chosenIds],
  );
  const { source, panelCounts, error } = useCombinedChart(
    chosen,
    columns,
    style,
  );
  const figureStyle = useMemo(
    () => parseFigureStyle(style.figureStyle),
    [style.figureStyle],
  );
  const { svg, status } = useManuscriptDiagramSvg(source, 0, figureStyle);
  // The counts follow the choice a moment later.
  const parts = chosen.flatMap(({ id }, index) => {
    const figure = figures.find((candidate) => candidate.id === id);
    return figure === undefined
      ? []
      : [{ figure, panelCount: panelCounts[index] ?? 1 }];
  });
  const caption = ownCaption ?? combinedCaption(parts);
  const isReady =
    chosen.length > 1 &&
    panelCounts.length === chosen.length &&
    svg !== null &&
    status === 'idle' &&
    caption.trim().length > 0;

  // "(a)", or "(b)–(c)" for a grid.
  const panelRange = (index: number): string => {
    const first = parts
      .slice(0, index)
      .reduce((sum, part) => sum + part.panelCount, 0);
    const count = parts[index]?.panelCount ?? 1;
    return count === 1
      ? `(${panelLetter(first)})`
      : `(${panelLetter(first)})–(${panelLetter(first + count - 1)})`;
  };
  const toggle = (id: string) =>
    setChosenIds((current) =>
      current.includes(id)
        ? current.filter((candidate) => candidate !== id)
        : [...current, id],
    );

  const explain = (error: unknown, fallback: string): string =>
    error instanceof PaperChangedError
      ? error.message
      : describeSaveError(error, fallback);

  const save = async () => {
    setIsSaving(true);
    try {
      const undo = await combine({
        parts,
        source,
        caption: caption.trim(),
        replacesParts,
      });
      enqueueSuccessSnackBar({
        message: `Combined ${chosen.length} charts into one figure`,
        ...(undo === null
          ? {}
          : {
              options: {
                buttonLabel: 'Undo',
                buttonOnClick: () =>
                  void undo().catch((error: unknown) =>
                    enqueueErrorSnackBar({
                      message: explain(error, 'Could not separate them again'),
                    }),
                  ),
                duration: UNDO_DURATION_IN_MS,
              },
            }),
      });
      onCombined();
    } catch (error) {
      enqueueErrorSnackBar({
        message: explain(error, 'Could not combine the charts'),
      });
      setIsSaving(false);
    }
  };

  return (
    <StyledForm>
      <StyledHint>
        Choose the charts in the order of their panels. Only GraphKit charts can
        be combined, because uploaded pictures have no data to redraw.
      </StyledHint>
      <StyledChoices role="group" aria-label="Charts to combine">
        {charts.map((chart) => {
          const index = chosenIds.indexOf(chart.id);
          return (
            <StyledChoice key={chart.id}>
              <input
                type="checkbox"
                checked={index >= 0}
                onChange={() => toggle(chart.id)}
              />
              <span>
                {index >= 0 ? <strong>{panelRange(index)} </strong> : null}
                {chart.name}
              </span>
            </StyledChoice>
          );
        })}
      </StyledChoices>
      {chosen.length > 1 ? (
        <>
          <Select
            dropdownId="figure-combine-columns"
            label="Arrangement"
            options={COLUMN_OPTIONS.filter(
              ({ value }) => value < 3 || chosen.length > 2,
            )}
            value={columns}
            onChange={setColumns}
          />
          {svg !== null ? (
            // GraphKit escapes every label it draws.
            <StyledPreview
              role="img"
              aria-label="Combined figure"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : null}
          {error.length > 0 || status === 'error' ? (
            <p role="alert">These charts cannot be drawn together. {error}</p>
          ) : null}
          <StyledField>
            Caption
            <StyledCaption
              value={caption}
              onChange={(event) => setOwnCaption(event.target.value)}
            />
          </StyledField>
          <StyledChoice>
            <input
              type="checkbox"
              checked={replacesParts}
              onChange={(event) => setReplacesParts(event.target.checked)}
            />
            <span>
              Replace the separate figures. They are deleted, the new figure
              holds their data, and the text then refers to its panels, such as
              Fig. 2a.
            </span>
          </StyledChoice>
          <StyledActions>
            <Button
              title="Combine"
              variant="primary"
              accent="blue"
              size="small"
              disabled={!isReady || isSaving}
              onClick={() => void save()}
            />
          </StyledActions>
        </>
      ) : null}
    </StyledForm>
  );
};
