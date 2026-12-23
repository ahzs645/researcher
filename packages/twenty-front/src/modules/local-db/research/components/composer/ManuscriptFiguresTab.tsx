import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ManuscriptChartTools } from '@/local-db/research/components/ManuscriptChartTools';
import { ManuscriptFigurePanel } from '@/local-db/research/components/ManuscriptFigurePanel';
import { type FigureStyle } from '@/local-db/research/manuscript/manuscriptFigureStyle';
import {
  type FigureLike,
  type JournalStyle,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

type ManuscriptFiguresTabProps = {
  manuscriptId: string;
  figures: FigureLike[];
  sections: SectionLike[];
  style: JournalStyle;
  onChanged: () => void;
  onSelectSection: (sectionId: string) => void;
  onFigureStyleChange: (figureStyle: FigureStyle | null) => Promise<void>;
};

const StyledTab = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
`;

export const ManuscriptFiguresTab = ({
  manuscriptId,
  figures,
  sections,
  style,
  onChanged,
  onSelectSection,
  onFigureStyleChange,
}: ManuscriptFiguresTabProps) => (
  <StyledTab>
    <ManuscriptChartTools
      manuscriptId={manuscriptId}
      figures={figures}
      sections={sections}
      style={style}
      onChanged={onChanged}
    >
      {(combineAction, combineForm) => (
        <ManuscriptFigurePanel
          toolbarActions={combineAction}
          toolbarForm={combineForm}
          manuscriptId={manuscriptId}
          figures={figures}
          sections={sections}
          style={style}
          onChanged={onChanged}
          onSelectSection={onSelectSection}
          onFigureStyleChange={onFigureStyleChange}
        />
      )}
    </ManuscriptChartTools>
  </StyledTab>
);
