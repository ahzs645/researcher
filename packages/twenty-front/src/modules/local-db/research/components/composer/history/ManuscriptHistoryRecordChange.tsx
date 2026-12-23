import { styled } from '@linaria/react';
import { useState } from 'react';
import { Tag } from 'twenty-ui/components';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchButton } from '@/local-db/research/components/interface/ResearchButton';
import { ManuscriptHistoryFigurePreview } from '@/local-db/research/components/composer/history/ManuscriptHistoryFigurePreview';
import { ManuscriptHistoryTextChange } from '@/local-db/research/components/composer/history/ManuscriptHistoryTextChange';
import {
  type PaperComparison,
  type RecordChange,
} from '@/local-db/research/history/researchHistoryCompare';
import {
  type FieldChange,
  textOf,
} from '@/local-db/research/history/researchHistoryCompareFields';
import { countChangedWords } from '@/local-db/research/history/researchHistoryTextDiff';

type ManuscriptHistoryRecordChangeProps = {
  change: RecordChange;
  chartStyles: PaperComparison['chartStyles'];
  isOpenAtFirst: boolean;
  isBusy: boolean;
  restoreLabel: string;
  // Absent when the chosen version has nothing to put back.
  onRestore?: () => void;
};

const STATUS_TAGS = {
  ADDED: { color: 'green', text: 'Added' },
  REMOVED: { color: 'red', text: 'Removed' },
  CHANGED: { color: 'blue', text: 'Changed' },
  MOVED: { color: 'purple', text: 'Moved' },
} as const;

const StyledCard = styled.section`
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
  min-width: 0;
  padding: ${themeCssVariables.spacing[3]} 0;

  & > header {
    align-items: center;
    color: ${themeCssVariables.font.color.primary};
    display: flex;
    flex-wrap: wrap;
    font-size: ${themeCssVariables.font.size.md};
    gap: ${themeCssVariables.spacing[2]};
  }

  & > header > button {
    margin-left: auto;
  }
`;

const StyledTitle = styled.span`
  font-weight: ${themeCssVariables.font.weight.medium};
  min-width: 0;
  overflow-wrap: anywhere;
`;

const StyledSummaryNote = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
`;

const StyledBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
`;

const StyledSides = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[3]};
`;

const StyledField = styled.div`
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[1]};
  overflow-wrap: anywhere;

  & ul {
    margin: 0;
    padding-left: ${themeCssVariables.spacing[5]};
  }
`;

const StyledFieldLabel = styled.div`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.xs};
  font-weight: ${themeCssVariables.font.weight.medium};
`;

const describeWordCount = (before: string, after: string): string => {
  const { added, removed } = countChangedWords(before, after);
  const parts = [
    ...(added > 0 ? [`${added} added`] : []),
    ...(removed > 0 ? [`${removed} removed`] : []),
  ];
  return parts.length === 0 ? 'spacing only' : `words: ${parts.join(', ')}`;
};

export const FieldChangeView = ({ field }: { field: FieldChange }) => (
  <StyledField>
    <StyledFieldLabel>
      {field.label}
      {field.kind === 'TEXT'
        ? ` (${describeWordCount(field.before, field.after)})`
        : null}
    </StyledFieldLabel>
    {field.kind === 'TEXT' ? (
      <ManuscriptHistoryTextChange before={field.before} after={field.after} />
    ) : field.kind === 'VALUE' ? (
      <div>
        {field.before} → {field.after}
      </div>
    ) : (
      <ul>
        {field.details.map((detail, index) => (
          <li key={index}>{detail}</li>
        ))}
      </ul>
    )}
  </StyledField>
);

export const ManuscriptHistoryRecordChange = ({
  change,
  chartStyles,
  isOpenAtFirst,
  isBusy,
  restoreLabel,
  onRestore,
}: ManuscriptHistoryRecordChangeProps) => {
  const [isOpen, setIsOpen] = useState(isOpenAtFirst);
  const onlyMoved =
    change.status === 'CHANGED' &&
    change.fields.length === 0 &&
    change.move !== undefined;
  const { color, text } = STATUS_TAGS[onlyMoved ? 'MOVED' : change.status];
  const isWholeText =
    change.objectName === 'manuscriptSection' && change.status !== 'CHANGED';

  return (
    <StyledCard>
      <header>
        <Tag color={color} text={text} preventShrink />
        <StyledTitle>{change.title}</StyledTitle>
        {change.fields.length > 0 ? (
          <StyledSummaryNote>
            {change.fields.map(({ label }) => label).join(', ')}
          </StyledSummaryNote>
        ) : null}
        <ResearchButton
          title={isOpen ? 'Hide changes' : 'Show changes'}
          level="text"
          aria-label={`${isOpen ? 'Hide' : 'Show'} changes to ${change.title}`}
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
        />
      </header>
      {isOpen ? (
        <StyledBody>
          {change.move !== undefined ? (
            <StyledField>
              <StyledFieldLabel>Place in the paper</StyledFieldLabel>
              <div>
                Was {change.move.before}, now {change.move.after}
              </div>
            </StyledField>
          ) : null}
          {change.objectName === 'figure' && !onlyMoved ? (
            <StyledSides>
              <ManuscriptHistoryFigurePreview
                heading="Before"
                figure={change.before}
                chartStyle={chartStyles.before}
              />
              <ManuscriptHistoryFigurePreview
                heading="After"
                figure={change.after}
                chartStyle={chartStyles.after}
              />
            </StyledSides>
          ) : null}
          {isWholeText ? (
            <ManuscriptHistoryTextChange
              before={textOf(change.before?.content)}
              after={textOf(change.after?.content)}
            />
          ) : null}
          {change.fields.map((field) => (
            <FieldChangeView key={field.field} field={field} />
          ))}
          {onRestore !== undefined ? (
            <div>
              <Button
                title={restoreLabel}
                variant="secondary"
                size="medium"
                disabled={isBusy}
                onClick={onRestore}
              />
            </div>
          ) : null}
        </StyledBody>
      ) : null}
    </StyledCard>
  );
};
