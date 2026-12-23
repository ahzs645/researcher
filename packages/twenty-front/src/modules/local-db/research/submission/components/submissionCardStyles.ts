import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchSelect } from '@/local-db/research/components/interface/ResearchSelect';
import {
  StyledResearchField,
  StyledResearchInput,
  StyledResearchTextarea,
} from '@/local-db/research/components/interface/ResearchFields';
// The parts the submission and revision cards share.

export const StyledCard = styled.section`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.md};
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[3]};
  min-width: 0;
  padding: ${themeCssVariables.spacing[4]};
`;

export const StyledCardTitle = styled.h2`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.lg};
  font-weight: ${themeCssVariables.font.weight.semiBold};
  margin: 0;
`;

export const StyledHint = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
  overflow-wrap: anywhere;
`;

export const StyledRows = styled.div`
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-direction: column;
`;

export const StyledRow = styled.div`
  align-items: flex-start;
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  gap: ${themeCssVariables.spacing[3]};
  justify-content: space-between;
  padding: ${themeCssVariables.spacing[3]} 0;

  @media (max-width: 720px) {
    flex-direction: column;
  }
`;

export const StyledRowCopy = styled.div`
  align-self: stretch;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
  min-width: 0;
  overflow-wrap: anywhere;
`;

export const StyledRowTitle = styled.div`
  color: ${themeCssVariables.font.color.primary};
  font-weight: ${themeCssVariables.font.weight.medium};
`;

export const StyledActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

export const StyledFields = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
`;

export const StyledField = StyledResearchField;

export const StyledInput = StyledResearchInput;

export const StyledTextarea = styled(StyledResearchTextarea)`
  field-sizing: content;
  max-height: 480px;
`;

export const StyledSelect = ResearchSelect;

export const StyledOption = styled.label`
  align-items: flex-start;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  display: flex;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]};
`;

export const StyledBadge = styled.span`
  background: ${themeCssVariables.background.transparent.light};
  border-radius: ${themeCssVariables.border.radius.pill};
  color: ${themeCssVariables.font.color.secondary};
  flex-shrink: 0;
  font-size: ${themeCssVariables.font.size.xs};
  padding: 1px ${themeCssVariables.spacing[2]};
  white-space: nowrap;

  &[data-tone='danger'] {
    color: ${themeCssVariables.font.color.danger};
  }

  &[data-tone='warning'] {
    color: ${themeCssVariables.color.orange};
  }

  &[data-tone='good'] {
    color: ${themeCssVariables.color.green};
  }
`;

export const StyledQuote = styled.blockquote`
  background: ${themeCssVariables.background.secondary};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.secondary};
  margin: 0;
  overflow-wrap: anywhere;
  padding: ${themeCssVariables.spacing[2]};
  white-space: pre-wrap;
`;

export const StyledLink = styled.a`
  color: ${themeCssVariables.font.color.secondary};
  text-decoration: underline;
`;
