import { type ReactNode, useMemo, useState } from 'react';
import { Button } from 'twenty-ui/input';

import { ManuscriptChartLibraryProvider } from '@/local-db/research/components/ManuscriptChartLibraryContext';
import { ManuscriptChartStyleButton } from '@/local-db/research/components/ManuscriptChartStyleButton';
import { ManuscriptFigureCombineForm } from '@/local-db/research/components/ManuscriptFigureCombineForm';
import { manuscriptChartLibrary } from '@/local-db/research/manuscript/manuscriptChartLibrary';
import { parseFigureStyle } from '@/local-db/research/manuscript/manuscriptFigureStyle';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { numberPaperAssets } from '@/local-db/research/paper-text/numberPaperAssets';
import {
  type FigureLike,
  type JournalStyle,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

type ManuscriptChartToolsProps = {
  manuscriptId: string;
  figures: FigureLike[];
  sections: SectionLike[];
  style: JournalStyle;
  onChanged: () => void;
  // Gets the buttons for its toolbar, and the form that belongs below it.
  children: (chartActions: ReactNode, combineForm: ReactNode) => ReactNode;
};

// What the charts of one paper can do together: take one style, be combined into
// one figure, and be offered as panels wherever a chart inside `children` is
// edited.
export const ManuscriptChartTools = ({
  manuscriptId,
  figures,
  sections,
  style,
  onChanged,
  children,
}: ManuscriptChartToolsProps) => {
  const { offPartIds } = usePaperData();
  const [isCombining, setIsCombining] = useState(false);
  const numbered = useMemo(
    () => numberPaperAssets(figures, style, sections, offPartIds),
    [figures, style, sections, offPartIds],
  );
  const charts = useMemo(() => manuscriptChartLibrary(numbered), [numbered]);

  const figureStyle = useMemo(
    () => parseFigureStyle(style.figureStyle),
    [style.figureStyle],
  );

  const chartActions =
    charts.length > 1 ? (
      <>
        <Button
          title={
            isCombining ? 'Cancel combining' : 'Combine charts into (a), (b)'
          }
          variant="secondary"
          size="medium"
          onClick={() => setIsCombining((isOpen) => !isOpen)}
        />
        <ManuscriptChartStyleButton
          charts={charts}
          figureStyle={figureStyle}
          onChanged={onChanged}
        />
      </>
    ) : null;

  const combineForm = isCombining ? (
    <ManuscriptFigureCombineForm
      manuscriptId={manuscriptId}
      figures={numbered}
      style={style}
      onCombined={() => {
        setIsCombining(false);
        onChanged();
      }}
    />
  ) : null;

  return (
    <ManuscriptChartLibraryProvider value={charts}>
      {children(chartActions, combineForm)}
    </ManuscriptChartLibraryProvider>
  );
};
