import { type IconComponent } from 'twenty-ui/display';

import {
  ResearchButton,
  type ResearchButtonLevel,
} from '@/local-db/research/components/interface/ResearchButton';
import { useResearchSidePanel } from '@/local-db/research/components/interface/useResearchSidePanel';

type ResearchSidePanelButtonProps = {
  panelId: string;
  title: string;
  Icon: IconComponent;
  level?: ResearchButtonLevel;
  ariaLabel?: string;
  isOpenAtFirst?: boolean;
};

// Opens a side panel, and closes it when pressed again.
export const ResearchSidePanelButton = ({
  panelId,
  title,
  Icon,
  level,
  ariaLabel,
  isOpenAtFirst,
}: ResearchSidePanelButtonProps) => {
  const { isOpen, open, close } = useResearchSidePanel(panelId, {
    isOpenAtFirst,
  });
  return (
    <ResearchButton
      title={title}
      Icon={Icon}
      level={level}
      aria-label={ariaLabel}
      aria-expanded={isOpen}
      data-opens-panel={panelId}
      onClick={isOpen ? close : open}
    />
  );
};
