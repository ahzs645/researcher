import {
  crossPlot,
  type Figure,
  isCrossPlot,
  publicationTarget,
} from '@ahzs645/graph-kit/report';
import { styled } from '@linaria/react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  type FigureStyle,
  journalFigureWidths,
  pickFigureStyle,
} from '@/local-db/research/manuscript/manuscriptFigureStyle';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';

type ManuscriptGraphKitToolbarProps = {
  figure: Figure;
  figureStyle: FigureStyle | null;
  style: JournalStyle;
  onChange: (figure: Figure) => void;
  onFigureStyleChange?: (figureStyle: FigureStyle | null) => void;
};

const StyledToolbar = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  margin: ${themeCssVariables.spacing[2]} 0;
`;

const StyledHint = styled.p`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.xs};
  margin: 0;
`;

export const ManuscriptGraphKitToolbar = ({
  figure,
  figureStyle,
  style,
  onChange,
  onFigureStyleChange,
}: ManuscriptGraphKitToolbarProps) => {
  const publication = figure.publication ?? {};
  const target = publicationTarget(figure);
  const isPaired =
    target === 'line' || target === 'scatter' || target === 'panels';
  const widths = journalFigureWidths(style);
  const journalName = style.name?.trim() || 'the journal';
  const sharedStyle = pickFigureStyle(figure.publication);

  const setWidth = (widthMm: number) =>
    onChange({
      ...figure,
      publication: { preset: 'journal', ...publication, widthMm },
    } as Figure);
  // Points joined by a line are not compared pair by pair, so a line chart
  // becomes a scatter plot, which also has no gap setting.
  const makeCrossPlot = () =>
    onChange({
      ...figure,
      ...(figure.kind === 'xy' && target === 'line'
        ? {
            options: { ...figure.options, view: 'scatter', maxGap: undefined },
          }
        : {}),
      publication: crossPlot({ preset: 'journal', ...publication }),
    } as Figure);

  return (
    <>
      <StyledToolbar>
        {isPaired ? (
          <Button
            title="1:1 cross plot"
            variant="secondary"
            size="small"
            disabled={isCrossPlot(figure.publication)}
            onClick={makeCrossPlot}
          />
        ) : null}
        {widths !== null ? (
          <>
            <Button
              title={`One column · ${widths.oneColumnMm} mm`}
              variant="secondary"
              size="small"
              disabled={publication.widthMm === widths.oneColumnMm}
              onClick={() => setWidth(widths.oneColumnMm)}
            />
            <Button
              title={`Two columns · ${widths.twoColumnsMm} mm`}
              variant="secondary"
              size="small"
              disabled={publication.widthMm === widths.twoColumnsMm}
              onClick={() => setWidth(widths.twoColumnsMm)}
            />
          </>
        ) : null}
        {onFigureStyleChange !== undefined ? (
          <>
            <Button
              title="Use this style for all charts"
              variant="secondary"
              size="small"
              disabled={
                sharedStyle === null ||
                JSON.stringify(sharedStyle) === JSON.stringify(figureStyle)
              }
              onClick={() => onFigureStyleChange(sharedStyle)}
            />
            {figureStyle !== null ? (
              <Button
                title="Clear the shared style"
                variant="secondary"
                size="small"
                onClick={() => onFigureStyleChange(null)}
              />
            ) : null}
          </>
        ) : null}
      </StyledToolbar>
      <StyledHint>
        {widths !== null
          ? `Column widths of ${journalName}. Check them against its author guide.`
          : 'Choose a journal template on the Export tab to get its column widths, or type a printed width under Style.'}
        {figureStyle !== null
          ? ' This paper has a shared chart style. Settings changed here apply to this figure only.'
          : ''}
      </StyledHint>
    </>
  );
};
