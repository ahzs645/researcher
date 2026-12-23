import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchSelect } from '@/local-db/research/components/interface/ResearchSelect';
import {
  StyledResearchField,
  StyledResearchInput,
  StyledResearchTextarea,
} from '@/local-db/research/components/interface/ResearchFields';
export const StyledDataStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
  min-width: 0;
`;

export const StyledDataRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
`;

export const StyledDataFields = styled.div`
  align-items: end;
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
`;

export const StyledDataField = StyledResearchField;

export const StyledDataCheckbox = styled.label`
  align-items: center;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  display: flex;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]};
`;

export const StyledDataInput = StyledResearchInput;

export const StyledDataSelect = ResearchSelect;

export const StyledDataTextarea = styled(StyledResearchTextarea)`
  font-family: ${themeCssVariables.code.font.family};
  min-height: 96px;
`;

export const StyledDataHint = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
  overflow-wrap: anywhere;
`;

export const StyledDataText = styled.div`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.sm};
  overflow-wrap: anywhere;
`;

export const StyledDataProblem = styled.div`
  color: ${themeCssVariables.font.color.danger};
  font-size: ${themeCssVariables.font.size.sm};
  overflow-wrap: anywhere;
`;

export const StyledDataNotice = styled.div`
  background: ${themeCssVariables.color.yellow3};
  border: 1px solid ${themeCssVariables.color.yellow7};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]};
  overflow-wrap: anywhere;
  padding: ${themeCssVariables.spacing[3]};

  & ul {
    margin: 0;
    padding-left: ${themeCssVariables.spacing[5]};
  }
`;

export const StyledDataList = styled.ul`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  list-style: none;
  margin: 0;
  padding: 0;
`;

export const StyledDataItem = styled.li`
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
  padding: ${themeCssVariables.spacing[3]} 0;
`;

export const StyledDataName = styled.span`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.md};
  font-weight: ${themeCssVariables.font.weight.medium};
  min-width: 0;
  overflow-wrap: anywhere;
`;

export const StyledDataCode = styled.code`
  background: ${themeCssVariables.background.transparent.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.secondary};
  font-family: ${themeCssVariables.code.font.family};
  font-size: ${themeCssVariables.font.size.sm};
  overflow-wrap: anywhere;
  padding: 0 ${themeCssVariables.spacing[1]};
`;

export const StyledDataSpacer = styled.span`
  flex: 1;
`;

// Wide tables move inside their own frame, never the page.
export const StyledDataTableFrame = styled.div`
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  max-height: 320px;
  overflow: auto;

  & table {
    border-collapse: collapse;
    color: ${themeCssVariables.font.color.primary};
    font-size: ${themeCssVariables.font.size.xs};
    font-variant-numeric: tabular-nums;
  }

  & th,
  & td {
    border-bottom: 1px solid ${themeCssVariables.border.color.light};
    max-width: 260px;
    overflow: hidden;
    padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  & th {
    background: ${themeCssVariables.background.secondary};
    font-weight: ${themeCssVariables.font.weight.medium};
    position: sticky;
    top: 0;
  }
`;
