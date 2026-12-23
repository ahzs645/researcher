import { styled } from '@linaria/react';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  StyledCard,
  StyledCardTitle,
  StyledOption,
} from '@/local-db/research/submission/components/submissionCardStyles';
import { ResearchSelect } from '@/local-db/research/components/interface/ResearchSelect';
import {
  StyledResearchField,
  StyledResearchInput,
} from '@/local-db/research/components/interface/ResearchFields';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';

export type ManuscriptSubmissionTracking = {
  journalConfirmed: boolean;
  status: string;
  submittedAt: string;
  version: string;
};

type ManuscriptSubmissionTrackingPanelProps = {
  initialValues: ManuscriptSubmissionTracking;
  onSave: (values: ManuscriptSubmissionTracking) => Promise<void>;
};

const StyledGrid = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  grid-template-columns: repeat(3, minmax(0, 1fr));

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
  }
`;

const StyledActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const today = () => new Date().toISOString().slice(0, 10);

const SAVE_SOURCE = 'submission-tracking';

export const ManuscriptSubmissionTrackingPanel = ({
  initialValues,
  onSave,
}: ManuscriptSubmissionTrackingPanelProps) => {
  const [values, setValues] = useState(initialValues);
  const { markUnsaved, trackSave } = useManuscriptSaveStatus();
  const { enqueueErrorSnackBar } = useSnackBar();
  const update = (next: Partial<ManuscriptSubmissionTracking>) => {
    setValues((current) => ({ ...current, ...next }));
    markUnsaved(SAVE_SOURCE);
  };
  const save = (nextValues = values) =>
    trackSave(() => onSave(nextValues), SAVE_SOURCE).catch(() =>
      enqueueErrorSnackBar({ message: 'Could not save submission tracking' }),
    );

  return (
    <StyledCard aria-labelledby="submission-tracking-title">
      <StyledCardTitle id="submission-tracking-title">
        Submission tracking
      </StyledCardTitle>
      <StyledGrid>
        <StyledResearchField>
          Status
          <ResearchSelect
            value={values.status}
            onChange={(event) => update({ status: event.target.value })}
          >
            <option value="OUTLINE">Outline</option>
            <option value="DRAFTING">Drafting</option>
            <option value="INTERNAL_REVIEW">Internal review</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="REVISION">In revision</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="PUBLISHED">Published</option>
          </ResearchSelect>
        </StyledResearchField>
        <StyledResearchField>
          Submission date
          <StyledResearchInput
            type="date"
            value={values.submittedAt}
            onChange={(event) => update({ submittedAt: event.target.value })}
          />
        </StyledResearchField>
        <StyledResearchField>
          Version / round
          <StyledResearchInput
            value={values.version}
            placeholder="e.g. Initial, R1, v2"
            onChange={(event) => update({ version: event.target.value })}
          />
        </StyledResearchField>
      </StyledGrid>
      <StyledOption>
        <input
          type="checkbox"
          checked={values.journalConfirmed}
          onChange={(event) =>
            update({ journalConfirmed: event.target.checked })
          }
        />
        Journal and article type confirmed
      </StyledOption>
      <StyledActions>
        <Button
          title="Mark as submitted"
          variant="primary"
          accent="blue"
          size="medium"
          onClick={() => {
            const next = {
              ...values,
              status: 'SUBMITTED',
              submittedAt: values.submittedAt || today(),
            };
            setValues(next);
            void save(next);
          }}
        />
        <Button
          title="Save tracking"
          variant="secondary"
          size="medium"
          onClick={() => void save()}
        />
      </StyledActions>
    </StyledCard>
  );
};
