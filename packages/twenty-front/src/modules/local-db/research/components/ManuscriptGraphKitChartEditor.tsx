import { blankChart } from '@ahzs645/graph-kit/editor';
import { ChartEditor } from '@ahzs645/graph-kit/react/ChartEditor';
import { type Figure } from '@ahzs645/graph-kit/report';
import { type ReactNode, useCallback, useEffect, useMemo } from 'react';

import { type ManuscriptGraphKitEditorProps } from '@/local-db/research/components/ManuscriptGraphKitEditor';
import { ManuscriptGraphKitToolbar } from '@/local-db/research/components/ManuscriptGraphKitToolbar';
import { useManuscriptChartLibrary } from '@/local-db/research/components/ManuscriptChartLibraryContext';
import { useChartStyleStore } from '@/local-db/research/hooks/useChartStyleStore';
import { loadFigureFonts } from '@/local-db/research/manuscript/manuscriptFigureFonts';
import {
  figureDotsPerInch,
  parseFigureStyle,
} from '@/local-db/research/manuscript/manuscriptFigureStyle';
import {
  drawGraphKitFigure,
  figureCheckOptions,
  readGraphKitSource,
  withFigureStyle,
  withoutFigureStyle,
  writeGraphKitSource,
} from '@/local-db/research/manuscript/manuscriptGraphKit';

type ManuscriptGraphKitChartEditorProps = ManuscriptGraphKitEditorProps;

// The chart editor keeps the figure to itself and only shows it to its
// toolbar, so that is where unsaved changes can be seen.
const ChartDraftReporter = ({
  children,
  source,
  onDraftChange,
}: {
  children: ReactNode;
  source: string;
  onDraftChange?: (source: string) => void;
}) => {
  useEffect(() => {
    onDraftChange?.(source);
    // Only a changed chart is news; the callback is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  return <>{children}</>;
};

// GraphKit's own editor, so every option it gains appears here too. The figure
// is opened as it looks in the paper, shared style included, and saved with
// only what is its own.
export const ManuscriptGraphKitChartEditor = ({
  source,
  style,
  fileName,
  applyLabel,
  onApply,
  onDraftChange,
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
  const library = useManuscriptChartLibrary();
  const charts = useMemo(
    () =>
      library
        .filter((entry) => entry.source !== source)
        .flatMap(({ name, source: chartSource }) => {
          try {
            return [{ name, figure: readGraphKitSource(chartSource) }];
          } catch {
            return [];
          }
        }),
    [library, source],
  );
  const styleStore = useChartStyleStore();
  const checkOptions = useMemo(() => figureCheckOptions(style), [style]);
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
      charts={charts}
      styleStore={styleStore}
      checkOptions={checkOptions}
      pngDpi={figureDotsPerInch(style)}
      pdfFonts={loadFigureFonts}
      onApply={(figure) =>
        onApply(writeGraphKitSource(withoutFigureStyle(figure, figureStyle)))
      }
      toolbar={(figure, change) => (
        <ChartDraftReporter
          source={writeGraphKitSource(withoutFigureStyle(figure, figureStyle))}
          onDraftChange={onDraftChange}
        >
          <ManuscriptGraphKitToolbar
            figure={figure}
            figureStyle={figureStyle}
            style={style}
            onChange={change}
            onFigureStyleChange={onFigureStyleChange}
          />
        </ChartDraftReporter>
      )}
    />
  );
};
