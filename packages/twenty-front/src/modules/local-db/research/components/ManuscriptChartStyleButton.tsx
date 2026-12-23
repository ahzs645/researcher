import { lazy, Suspense, useState } from 'react';

import { ResearchButton } from '@/local-db/research/components/interface/ResearchButton';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { type ManuscriptChart } from '@/local-db/research/manuscript/manuscriptChartLibrary';
import { type FigureStyle } from '@/local-db/research/manuscript/manuscriptFigureStyle';
import { useModal } from '@/ui/layout/modal/hooks/useModal';

const DIALOG_ID = 'style-several-charts';

// The chart code is only downloaded once someone styles a chart.
const ManuscriptChartStyleDialog = lazy(() =>
  import('@/local-db/research/components/ManuscriptChartStyleDialog').then(
    (module) => ({ default: module.ManuscriptChartStyleDialog }),
  ),
);

type ManuscriptChartStyleButtonProps = {
  charts: ManuscriptChart[];
  figureStyle: FigureStyle | null;
  onChanged: () => void;
};

export const ManuscriptChartStyleButton = ({
  charts,
  figureStyle,
  onChanged,
}: ManuscriptChartStyleButtonProps) => {
  const { flush } = useManuscriptSaveStatus();
  const { openModal } = useModal();
  const [isOpen, setIsOpen] = useState(false);

  const open = async () => {
    // A chart open for editing is styled as it is on the screen.
    await flush();
    setIsOpen(true);
    openModal(DIALOG_ID);
  };

  return (
    <>
      <ResearchButton
        title="Style several charts…"
        onClick={() => void open()}
      />
      {isOpen ? (
        <Suspense fallback={null}>
          <ManuscriptChartStyleDialog
            dialogId={DIALOG_ID}
            charts={charts}
            figureStyle={figureStyle}
            onChanged={onChanged}
            onClose={() => setIsOpen(false)}
          />
        </Suspense>
      ) : null}
    </>
  );
};
