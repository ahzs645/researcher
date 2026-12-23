import { type ReactNode, useMemo, useState } from 'react';
import { Button } from 'twenty-ui/input';

import { ManuscriptChartLibraryProvider } from '@/local-db/research/components/ManuscriptChartLibraryContext';
import { ManuscriptFigureCombineForm } from '@/local-db/research/components/ManuscriptFigureCombineForm';
import { manuscriptChartLibrary } from '@/local-db/research/manuscript/manuscriptChartLibrary';
import { numberAssets } from '@/local-db/research/manuscript/manuscriptNumbering';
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
  children: ReactNode;
};

// What the charts of one paper can do together: be combined into one figure,
// and be offered as panels wherever a chart inside `children` is edited.
export const ManuscriptChartTools = ({
  manuscriptId,
  figures,
  sections,
  style,
  onChanged,
  children,
}: ManuscriptChartToolsProps) => {
  const [isCombining, setIsCombining] = useState(false);
  const numbered = useMemo(
    () => numberAssets(figures, style, sections),
    [figures, style, sections],
  );
  const charts = useMemo(() => manuscriptChartLibrary(numbered), [numbered]);

  return (
    <ManuscriptChartLibraryProvider value={charts}>
      {charts.length > 1 ? (
        <div>
          <Button
            title={
              isCombining ? 'Cancel combining' : 'Combine charts into (a), (b)'
            }
            variant="secondary"
            size="small"
            onClick={() => setIsCombining((isOpen) => !isOpen)}
          />
        </div>
      ) : null}
      {isCombining ? (
        <ManuscriptFigureCombineForm
          manuscriptId={manuscriptId}
          figures={numbered}
          style={style}
          onCombined={() => {
            setIsCombining(false);
            onChanged();
          }}
        />
      ) : null}
      {children}
    </ManuscriptChartLibraryProvider>
  );
};
