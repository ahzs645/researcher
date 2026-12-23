import { styled } from '@linaria/react';
import katex from 'katex';
import { type DataSourceRecord } from 'twenty-shared/data-source';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ManuscriptTableView } from '@/local-db/research/components/ManuscriptTableView';
import { useManuscriptDiagramSvg } from '@/local-db/research/hooks/useManuscriptDiagramSvg';
import { isChartWithPreview } from '@/local-db/research/manuscript/manuscriptChartPreview';
import { type FigureStyle } from '@/local-db/research/manuscript/manuscriptFigureStyle';
import { resolveFigureImage } from '@/local-db/research/manuscript/manuscriptImages';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

import 'katex/dist/katex.min.css';

type ManuscriptHistoryFigurePreviewProps = {
  heading: string;
  figure: DataSourceRecord | undefined;
  chartStyle: FigureStyle | null;
};

const StyledSide = styled.figure`
  display: flex;
  flex: 1 1 260px;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
  margin: 0;
  min-width: 0;
`;

const StyledHeading = styled.figcaption`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.xs};
  font-weight: ${themeCssVariables.font.weight.medium};
`;

const StyledFrame = styled.div`
  align-items: center;
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.tertiary};
  display: flex;
  flex: 1;
  font-size: ${themeCssVariables.font.size.xs};
  justify-content: center;
  min-height: 80px;
  overflow: auto;
  padding: ${themeCssVariables.spacing[2]};
`;

// Artwork is made for a white page, so it is shown on one in either theme.
// oxlint-disable-next-line twenty/no-hardcoded-colors
const StyledPaper = styled(StyledFrame)`
  background: #ffffff;
  color: #111111;

  & img,
  & svg {
    height: auto;
    max-height: 420px;
    max-width: 100%;
  }
`;

const isFilled = (value: string | null | undefined): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const FigureArtwork = ({
  figure,
  label,
  chartStyle,
}: {
  figure: FigureLike;
  label: string;
  chartStyle: FigureStyle | null;
}) => {
  const image = resolveFigureImage(figure);
  const isChart = isChartWithPreview(figure);
  const { svg, status } = useManuscriptDiagramSvg(
    image.kind === 'none' || isChart ? figure.diagramSource : null,
    0,
    chartStyle,
  );

  if (image.kind !== 'none' && (!isChart || status === 'error')) {
    return (
      <StyledPaper>
        <img src={image.src} alt={label} />
      </StyledPaper>
    );
  }
  if (svg !== null) {
    return (
      // Both renderers build this markup themselves and escape its labels.
      <StyledPaper
        role="img"
        aria-label={label}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    );
  }
  if (isFilled(figure.diagramSource)) {
    return (
      <StyledFrame>
        {status === 'error' ? 'This version cannot be drawn.' : 'Drawing…'}
      </StyledFrame>
    );
  }
  if (isFilled(figure.tableData)) {
    return (
      <StyledFrame>
        <ManuscriptTableView
          markdown={figure.tableData}
          tableStyle="ACADEMIC"
        />
      </StyledFrame>
    );
  }
  if (isFilled(figure.equationLatex)) {
    return (
      <StyledFrame
        dangerouslySetInnerHTML={{
          __html: katex.renderToString(figure.equationLatex, {
            displayMode: true,
            throwOnError: false,
          }),
        }}
      />
    );
  }
  return <StyledFrame>No picture yet</StyledFrame>;
};

export const ManuscriptHistoryFigurePreview = ({
  heading,
  figure,
  chartStyle,
}: ManuscriptHistoryFigurePreviewProps) => (
  <StyledSide>
    <StyledHeading>{heading}</StyledHeading>
    {figure === undefined ? (
      <StyledFrame>Not in this version</StyledFrame>
    ) : (
      <FigureArtwork
        figure={figure as FigureLike}
        label={`${String(figure.name ?? 'Figure')}, ${heading}`}
        chartStyle={chartStyle}
      />
    )}
  </StyledSide>
);
