import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchButton } from '@/local-db/research/components/interface/ResearchButton';
import {
  StyledResearchInput,
  StyledResearchTextarea,
} from '@/local-db/research/components/interface/ResearchFields';
import {
  type ResolvedSubmissionRequirementItem,
  type SubmissionConflict,
} from '@/local-db/research/manuscript/manuscriptSubmissionRequirements';

type ManuscriptSubmissionRequirementRowProps = {
  item: ResolvedSubmissionRequirementItem;
  conflict?: SubmissionConflict;
  onChange: (value: string) => void;
  onRemove: () => void;
  onUseManuscriptValue: () => void;
  onKeepJournalValue: () => void;
};

const StyledRow = styled.div`
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  padding: ${themeCssVariables.spacing[3]} 0;
`;

const StyledHeading = styled.div`
  align-items: center;
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledDot = styled.span<{ filled: boolean }>`
  background: ${({ filled }) =>
    filled ? themeCssVariables.color.green : themeCssVariables.color.orange};
  border-radius: 50%;
  height: 8px;
  width: 8px;
`;

const StyledLabel = styled.span`
  color: ${themeCssVariables.font.color.primary};
  flex: 1;
  font-size: ${themeCssVariables.font.size.sm};
  font-weight: ${themeCssVariables.font.weight.medium};
`;

const StyledRequired = styled.span`
  color: ${themeCssVariables.color.red};
`;

const StyledTextarea = styled(StyledResearchTextarea)`
  min-height: 80px;
`;

const StyledHint = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
`;

const StyledConflictBadge = styled.span`
  background: ${themeCssVariables.background.transparent.orange};
  border-radius: ${themeCssVariables.border.radius.pill};
  color: ${themeCssVariables.color.orange};
  font-size: ${themeCssVariables.font.size.xs};
  padding: 1px ${themeCssVariables.spacing[1]};
`;

const StyledConflict = styled.div`
  background: ${themeCssVariables.background.transparent.orange};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.xs};
  gap: ${themeCssVariables.spacing[1]};
  padding: ${themeCssVariables.spacing[2]};
`;

const StyledConflictActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

export const ManuscriptSubmissionRequirementRow = ({
  item,
  conflict,
  onChange,
  onRemove,
  onUseManuscriptValue,
  onKeepJournalValue,
}: ManuscriptSubmissionRequirementRowProps) => {
  const label = item.definition.label;
  const editor =
    item.definition.kind === 'SHORT_TEXT' ? (
      <StyledResearchInput
        aria-label={label}
        value={item.value}
        onChange={(event) => onChange(event.target.value)}
      />
    ) : (
      <StyledTextarea
        aria-label={label}
        value={item.value}
        onChange={(event) => onChange(event.target.value)}
      />
    );

  return (
    <StyledRow>
      <StyledHeading>
        <StyledDot
          filled={item.filled}
          aria-label={item.filled ? 'Filled' : 'Empty'}
        />
        <StyledLabel>
          {label}{' '}
          {item.required ? (
            <StyledRequired aria-label="Required">*</StyledRequired>
          ) : null}
        </StyledLabel>
        {conflict !== undefined ? (
          <StyledConflictBadge>Conflict</StyledConflictBadge>
        ) : null}
        <ResearchButton
          title="Remove"
          level="text"
          aria-label={`Remove ${label}`}
          onClick={onRemove}
        />
      </StyledHeading>
      {editor}
      {item.definition.kind === 'LIST' ? (
        <StyledHint>Enter one item per line.</StyledHint>
      ) : null}
      {item.definition.maxCharacters !== undefined ? (
        <StyledHint>
          {item.value.trim().length} of {item.definition.maxCharacters}{' '}
          characters, spaces included
        </StyledHint>
      ) : null}
      {conflict !== undefined ? (
        <StyledConflict>
          <span>{conflict.message}</span>
          <span>Journal snapshot: {conflict.journalValue || 'Empty'}</span>
          <span>Manuscript: {conflict.manuscriptValue || 'Empty'}</span>
          <StyledConflictActions>
            <ResearchButton
              title="Use manuscript value"
              onClick={onUseManuscriptValue}
            />
            <ResearchButton
              title="Keep journal value"
              onClick={onKeepJournalValue}
            />
          </StyledConflictActions>
        </StyledConflict>
      ) : null}
    </StyledRow>
  );
};
