import { styled } from '@linaria/react';
import { IconAdjustments } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchSidePanel } from '@/local-db/research/components/interface/ResearchSidePanel';
import { ResearchSidePanelButton } from '@/local-db/research/components/interface/ResearchSidePanelButton';
import { ResearchStatus } from '@/local-db/research/components/interface/ResearchStatus';
import { ManuscriptExportProfileSummary } from '@/local-db/research/components/ManuscriptExportProfileSummary';
import { ManuscriptExportStyleControls } from '@/local-db/research/components/ManuscriptExportStyleControls';
import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import { type ManuscriptExportStyleOverrides } from '@/local-db/research/manuscript/manuscriptExportStyleOverrides';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';

type ManuscriptExportStyleCardProps = {
  bundle: ManuscriptBundle;
  hasUnsavedSettings: boolean;
  isSavingSettings: boolean;
  style: JournalStyle;
  styleOverrides: ManuscriptExportStyleOverrides;
  onChange: (updates: ManuscriptExportStyleOverrides) => void;
  onSave: () => void;
};

const StyledActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const STYLE_PANEL_ID = 'export-style';

export const ManuscriptExportStyleCard = ({
  bundle,
  hasUnsavedSettings,
  isSavingSettings,
  style,
  styleOverrides,
  onChange,
  onSave,
}: ManuscriptExportStyleCardProps) => {
  const saveButton = (
    <Button
      title={isSavingSettings ? 'Saving settings…' : 'Save export settings'}
      variant="primary"
      accent="blue"
      size="medium"
      disabled={isSavingSettings}
      onClick={onSave}
    />
  );
  return (
    <StyledExportCard>
      <StyledExportCardHeader>
        <StyledExportCardTitle>Style settings</StyledExportCardTitle>
        <StyledExportCardDescription>
          Page, text, front matter, figures and tables of every export.
        </StyledExportCardDescription>
      </StyledExportCardHeader>
      <ManuscriptExportProfileSummary bundle={bundle} />
      <StyledActions>
        <ResearchSidePanelButton
          panelId={STYLE_PANEL_ID}
          title="Change style settings"
          Icon={IconAdjustments}
        />
        {hasUnsavedSettings ? (
          <>
            {saveButton}
            <ResearchStatus kind="note">Not saved yet</ResearchStatus>
          </>
        ) : null}
      </StyledActions>
      <ResearchSidePanel
        panelId={STYLE_PANEL_ID}
        title="Style settings"
        subject="They apply only to this paper. The journal profile stays as it is."
        footer={saveButton}
      >
        <ManuscriptExportStyleControls
          style={style}
          styleOverrides={styleOverrides}
          onChange={onChange}
        />
      </ResearchSidePanel>
    </StyledExportCard>
  );
};
