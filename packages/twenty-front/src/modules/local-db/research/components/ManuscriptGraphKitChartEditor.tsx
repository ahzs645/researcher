import { blankChart } from '@ahzs645/graph-kit/editor';
import { ChartEditor } from '@ahzs645/graph-kit/react/ChartEditor';
import { type Figure } from '@ahzs645/graph-kit/report';
import { useCallback, useMemo } from 'react';

import { type ManuscriptGraphKitEditorProps } from '@/local-db/research/components/ManuscriptGraphKitEditor';
import { ManuscriptGraphKitToolbar } from '@/local-db/research/components/ManuscriptGraphKitToolbar';
import { parseFigureStyle } from '@/local-db/research/manuscript/manuscriptFigureStyle';
import {
  drawGraphKitFigure,
  readGraphKitSource,
  withFigureStyle,
  withoutFigureStyle,
  writeGraphKitSource,
} from '@/local-db/research/manuscript/manuscriptGraphKit';

type ManuscriptGraphKitChartEditorProps = ManuscriptGraphKitEditorProps;

// GraphKit's own editor, so every option it gains appears here too. The figure
// is opened as it looks in the paper, shared style included, and saved with
// only what is its own.
export const ManuscriptGraphKitChartEditor = ({
  source,
  style,
  fileName,
  applyLabel,
  onApply,
  onFigureStyleChange,
}: ManuscriptGraphKitChartEditorProps) => {
  const figureStyle = useMemo(
    () => parseFigureStyle(style.figureStyle),
    [style.figureStyle],
  );
  const opened = useMemo((): { figure: Figure } | { error: string } => {
    if (source.trim().length === 0) return { figure: blankChart() };
    try {
      return {
        figure: withFigureStyle(readGraphKitSource(source), figureStyle),
      };
    } catch (error) {
      return { error: String(error) };
    }
  }, [source, figureStyle]);
  const render = useCallback(
    (figure: Figure) =>
      // Without settings of its own the figure takes the shared style.
      drawGraphKitFigure(
        figure,
        figure.publication === undefined ? figureStyle : null,
      ),
    [figureStyle],
  );

  if ('error' in opened) {
    return <p role="alert">This chart cannot be opened. {opened.error}</p>;
  }

  return (
    <ChartEditor
      initial={opened.figure}
      render={render}
      fileName={fileName}
      applyLabel={applyLabel}
      onApply={(figure) =>
        onApply(writeGraphKitSource(withoutFigureStyle(figure, figureStyle)))
      }
      toolbar={(figure, change) => (
        <ManuscriptGraphKitToolbar
          figure={figure}
          figureStyle={figureStyle}
          style={style}
          onChange={change}
          onFigureStyleChange={onFigureStyleChange}
        />
      )}
    />
  );
};
