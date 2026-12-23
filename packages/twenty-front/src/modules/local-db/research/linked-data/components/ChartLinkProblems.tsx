import { describeChartLinkProblems } from '@/local-db/research/linked-data/chartLinkState';
import {
  StyledDataProblem,
  StyledDataStack,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { usePaperDataChange } from '@/local-db/research/linked-data/hooks/usePaperDataChange';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

type ChartLinkProblemsProps = { figure: FigureLike };

// What the author must know about the data of a chart, without opening
// anything.
export const ChartLinkProblems = ({ figure }: ChartLinkProblemsProps) => {
  const { datasets } = usePaperData();
  const { isAvailable } = usePaperDataChange();
  const problems = isAvailable
    ? describeChartLinkProblems(figure, datasets)
    : [];
  if (problems.length === 0) return null;
  return (
    <StyledDataStack role="status">
      {problems.map(({ message }) => (
        <StyledDataProblem key={message}>{message}</StyledDataProblem>
      ))}
    </StyledDataStack>
  );
};
