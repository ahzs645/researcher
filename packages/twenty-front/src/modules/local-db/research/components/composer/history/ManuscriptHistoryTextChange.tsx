import { styled } from '@linaria/react';
import { useMemo } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { diffText } from '@/local-db/research/history/researchHistoryTextDiff';

type ManuscriptHistoryTextChangeProps = {
  before: string;
  after: string;
};

// More unchanged paragraphs than this in a row are folded away.
const SHOWN_UNCHANGED_PARAGRAPHS = 2;

const StyledText = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]};
  line-height: 1.6;
  overflow-wrap: anywhere;
  padding: ${themeCssVariables.spacing[3]};
  white-space: pre-wrap;

  & p {
    margin: 0;
  }

  & ins {
    background: ${themeCssVariables.color.transparent.green3};
    text-decoration: underline;
    text-decoration-color: ${themeCssVariables.color.green};
    text-underline-offset: 2px;
  }

  & del {
    background: ${themeCssVariables.color.transparent.red3};
    color: ${themeCssVariables.font.color.secondary};
    text-decoration: line-through;
    text-decoration-color: ${themeCssVariables.color.red};
  }
`;

const StyledUnchanged = styled.div`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};

  & summary {
    color: ${themeCssVariables.font.color.tertiary};
    cursor: pointer;
    font-size: ${themeCssVariables.font.size.xs};
  }
`;

const Paragraphs = ({ paragraphs }: { paragraphs: string[] }) =>
  paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>);

export const ManuscriptHistoryTextChange = ({
  before,
  after,
}: ManuscriptHistoryTextChangeProps) => {
  const blocks = useMemo(() => diffText(before, after), [before, after]);

  if (blocks.length === 0) {
    return (
      <StyledText>
        <StyledUnchanged>No text yet</StyledUnchanged>
      </StyledText>
    );
  }

  return (
    <StyledText>
      {blocks.map((block, blockIndex) => {
        if (block.kind === 'CHANGED') {
          return (
            <p key={blockIndex}>
              {block.parts.map((part, partIndex) =>
                part.kind === 'ADDED' ? (
                  <ins key={partIndex}>{part.text}</ins>
                ) : part.kind === 'REMOVED' ? (
                  <del key={partIndex}>{part.text}</del>
                ) : (
                  <span key={partIndex}>{part.text}</span>
                ),
              )}
            </p>
          );
        }
        // Blank lines only separate paragraphs, which the layout does already.
        const paragraphs = block.paragraphs.filter(
          (paragraph) => paragraph.trim().length > 0,
        );
        if (paragraphs.length === 0) return null;
        return (
          <StyledUnchanged key={blockIndex}>
            {paragraphs.length <= SHOWN_UNCHANGED_PARAGRAPHS ? (
              <Paragraphs paragraphs={paragraphs} />
            ) : (
              <details>
                <summary>{paragraphs.length} unchanged paragraphs</summary>
                <Paragraphs paragraphs={paragraphs} />
              </details>
            )}
          </StyledUnchanged>
        );
      })}
    </StyledText>
  );
};
