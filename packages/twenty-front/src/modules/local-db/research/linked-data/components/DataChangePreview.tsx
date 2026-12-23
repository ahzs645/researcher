import { styled } from '@linaria/react';
import { useMemo } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ManuscriptHistoryFigurePreview } from '@/local-db/research/components/composer/history/ManuscriptHistoryFigurePreview';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import {
  StyledDataCode,
  StyledDataHint,
  StyledDataItem,
  StyledDataList,
  StyledDataName,
  StyledDataNotice,
  StyledDataProblem,
  StyledDataRow,
  StyledDataStack,
  StyledDataText,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { ValueStateText } from '@/local-db/research/linked-data/components/ValueText';
import {
  type DataChangePlan,
  type FigureChange,
} from '@/local-db/research/linked-data/planDataChange';
import { type FigureStyle } from '@/local-db/research/manuscript/manuscriptFigureStyle';

const StyledSides = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[3]};
`;

const StyledOld = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
  text-decoration: line-through;
`;

const StyledHeading = styled.h3`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.md};
  font-weight: ${themeCssVariables.font.weight.semiBold};
  margin: 0;
`;

const pointsText = ({
  label,
  pointsBefore,
  pointsAfter,
}: FigureChange['series'][number]): string =>
  pointsBefore === pointsAfter
    ? `${label}: ${pointsAfter} points`
    : `${label}: ${pointsBefore} → ${pointsAfter} points`;

const FigureChangeView = ({
  change,
  chartStyle,
}: {
  change: FigureChange;
  chartStyle: FigureStyle | null;
}) => {
  const [before, after] = useMemo(
    () =>
      [change.sourceBefore, change.sourceAfter].map((diagramSource) => ({
        id: change.id,
        name: change.name,
        imageSource: 'DIAGRAM',
        diagramSource,
      })),
    [change],
  );
  return (
    <StyledDataItem>
      <StyledDataRow>
        <StyledDataName>{change.name}</StyledDataName>
        <StyledDataCode>#{change.key}</StyledDataCode>
      </StyledDataRow>
      {change.series.length > 0 ? (
        <StyledDataHint>
          {change.series.map(pointsText).join('; ')}
        </StyledDataHint>
      ) : null}
      {change.overwritten.length > 0 ? (
        <StyledDataNotice>
          {change.overwritten.map((label) => `“${label}”`).join(', ')} was
          edited by hand since it was linked. Those edits are replaced.
        </StyledDataNotice>
      ) : null}
      {change.notes.map((note) => (
        <StyledDataHint key={note}>{note}</StyledDataHint>
      ))}
      {change.sourceBefore !== change.sourceAfter ? (
        <StyledSides>
          <ManuscriptHistoryFigurePreview
            heading="Now"
            figure={before}
            chartStyle={chartStyle}
          />
          <ManuscriptHistoryFigurePreview
            heading="After"
            figure={after}
            chartStyle={chartStyle}
          />
        </StyledSides>
      ) : (
        <StyledDataHint>The chart itself looks the same.</StyledDataHint>
      )}
    </StyledDataItem>
  );
};

export const isEmptyPlan = ({ figures, values }: DataChangePlan): boolean =>
  figures.length === 0 && values.length === 0;

type DataChangePreviewProps = {
  plan: DataChangePlan;
  // Papers beside this one that use the same data.
  otherPapers?: string[];
};

export const DataChangePreview = ({
  plan,
  otherPapers = [],
}: DataChangePreviewProps) => {
  const { chartStyle } = usePaperData();
  const unchangedCount =
    plan.unchangedFigureKeys.length + plan.unchangedValueNames.length;

  return (
    <StyledDataStack>
      {isEmptyPlan(plan) ? (
        <StyledDataText>
          No chart and no number of this paper changes.
        </StyledDataText>
      ) : null}
      {plan.values.length > 0 ? (
        <>
          <StyledHeading>Numbers ({plan.values.length})</StyledHeading>
          <StyledDataList>
            {plan.values.map(({ name, before, after }) => (
              <StyledDataItem key={name}>
                <StyledDataRow>
                  <StyledDataCode>{name}</StyledDataCode>
                  <StyledDataText>
                    <StyledOld>
                      <ValueStateText state={before} />
                    </StyledOld>{' '}
                    → <ValueStateText state={after} />
                  </StyledDataText>
                </StyledDataRow>
                {after.status !== 'READY' ? (
                  <StyledDataProblem>{after.reason}</StyledDataProblem>
                ) : null}
              </StyledDataItem>
            ))}
          </StyledDataList>
        </>
      ) : null}
      {plan.figures.length > 0 ? (
        <>
          <StyledHeading>Charts ({plan.figures.length})</StyledHeading>
          <StyledDataList>
            {plan.figures.map((change) => (
              <FigureChangeView
                key={change.id}
                change={change}
                chartStyle={chartStyle}
              />
            ))}
          </StyledDataList>
        </>
      ) : null}
      {unchangedCount > 0 ? (
        <StyledDataHint>
          Stay the same:{' '}
          {[
            ...plan.unchangedFigureKeys.map((key) => `#${key}`),
            ...plan.unchangedValueNames,
          ].join(', ')}
        </StyledDataHint>
      ) : null}
      {plan.unlinkedFigureKeys.length > 0 ? (
        <StyledDataNotice>
          {plan.unlinkedFigureKeys.map((key) => `#${key}`).join(', ')} was made
          from these data but is not linked to them, so it stays as it is.
        </StyledDataNotice>
      ) : null}
      {otherPapers.length > 0 ? (
        <StyledDataNotice>
          Also used by {otherPapers.map((name) => `“${name}”`).join(', ')}. That
          paper is not changed now. It says its charts and numbers are out of
          date until you update them there.
        </StyledDataNotice>
      ) : null}
    </StyledDataStack>
  );
};
