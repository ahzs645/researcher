import { styled } from '@linaria/react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchShowMore } from '@/local-db/research/components/interface/ResearchShowMore';
import {
  type SubmissionCheckTarget,
  type SubmissionReadiness,
} from '@/local-db/research/manuscript/manuscriptSubmission';

type ManuscriptSubmissionReadinessPanelProps = {
  readiness: SubmissionReadiness;
  onNavigate?: (target: SubmissionCheckTarget, sectionId?: string) => void;
  title?: string;
};

const StyledReadiness = styled.section`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]};

  & > h3 {
    color: ${themeCssVariables.font.color.primary};
    font-size: ${themeCssVariables.font.size.md};
    font-weight: ${themeCssVariables.font.weight.medium};
    margin: 0;
  }

  & > h3 > span {
    color: ${themeCssVariables.font.color.secondary};
    font-weight: ${themeCssVariables.font.weight.regular};
  }
`;

const StyledCheck = styled.div`
  align-items: center;
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[3]};
  justify-content: space-between;
  min-height: 24px;

  &[data-severity='ERROR'] {
    color: ${themeCssVariables.font.color.danger};
  }

  &[data-severity='READY'] {
    color: ${themeCssVariables.font.color.tertiary};
  }
`;

const StyledCheckCopy = styled.span`
  min-width: 0;
`;

const CHECK_SIGNS = {
  READY: { sign: '✓', name: 'Passed' },
  WARNING: { sign: '•', name: 'Warning' },
  ERROR: { sign: '!', name: 'Required' },
};

const ReadinessCheck = ({
  check,
  onNavigate,
}: {
  check: SubmissionReadiness['checks'][number];
  onNavigate?: (target: SubmissionCheckTarget, sectionId?: string) => void;
}) => (
  <StyledCheck data-severity={check.severity}>
    <StyledCheckCopy>
      <span role="img" aria-label={CHECK_SIGNS[check.severity].name}>
        {CHECK_SIGNS[check.severity].sign}
      </span>{' '}
      {check.label}: {check.detail}
    </StyledCheckCopy>
    {check.severity !== 'READY' &&
    check.target !== undefined &&
    onNavigate !== undefined ? (
      <Button
        title="Go fix"
        ariaLabel={`Go fix: ${check.label}`}
        variant="tertiary"
        size="small"
        onClick={() => onNavigate(check.target!, check.sectionId)}
      />
    ) : null}
  </StyledCheck>
);

export const ManuscriptSubmissionReadinessPanel = ({
  readiness,
  onNavigate,
  title = 'Submission readiness',
}: ManuscriptSubmissionReadinessPanelProps) => {
  // What stops a submission comes first. What is fine only shows when asked.
  const open = [
    ...readiness.checks.filter((check) => check.severity === 'ERROR'),
    ...readiness.checks.filter((check) => check.severity === 'WARNING'),
  ];
  const passed = readiness.checks.filter((check) => check.severity === 'READY');
  return (
    <StyledReadiness aria-label={title}>
      <h3>
        {title}{' '}
        <span>
          {readiness.readyCount} ready / {readiness.warningCount} warnings
          {readiness.errorCount > 0
            ? ` / ${readiness.errorCount} required items missing`
            : ''}
        </span>
      </h3>
      {open.map((check) => (
        <ReadinessCheck key={check.id} check={check} onNavigate={onNavigate} />
      ))}
      {passed.length > 0 ? (
        <ResearchShowMore
          id={`passed-checks-${title}`}
          what={`${passed.length} passed ${passed.length === 1 ? 'check' : 'checks'}`}
        >
          {passed.map((check) => (
            <ReadinessCheck key={check.id} check={check} />
          ))}
        </ResearchShowMore>
      ) : null}
    </StyledReadiness>
  );
};
