import {
  StyledDataHint,
  StyledDataProblem,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { PrintedValue } from '@/local-db/research/linked-data/components/ValueText';
import { resolveSectionText } from '@/local-db/research/paper-text/resolvePaperText';

type PrintedTextPreviewProps = {
  text: string;
  place: string;
};

// What a plain text field prints, once it holds numbers or optional passages.
export const PrintedTextPreview = ({
  text,
  place,
}: PrintedTextPreviewProps) => {
  const { manuscriptId, text: context } = usePaperData();
  if (manuscriptId === '' || !/\{\{|\[\[option:/.test(text)) return null;
  const printed = resolveSectionText(text, context, place);
  return (
    <div role="status">
      <StyledDataHint>
        Prints as: <PrintedValue text={printed.text} />
      </StyledDataHint>
      {printed.problems.map(({ message }) => (
        <StyledDataProblem key={message}>{message}</StyledDataProblem>
      ))}
    </div>
  );
};
