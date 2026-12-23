import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type ReviewItem } from '@/local-db/research/word-review/wordReviewTypes';

const StyledSentence = styled.p`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.md};
  line-height: 1.6;
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;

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

  & mark {
    background: ${themeCssVariables.color.transparent.yellow3};
    color: inherit;
  }
`;

// A space or a paragraph end that was added alone would not be seen.
const visible = (text: string): string =>
  text.trim().length > 0
    ? text
    : text.replaceAll(' ', '␣').replaceAll('\n', '¶');

// A change in its sentence, as it reads on paper.
export const WordReviewChangeText = ({ item }: { item: ReviewItem }) => {
  const { added, after, before, kind, removed } = item;
  // What is moved or new stands on its own, and ends before the next one.
  const isOwnParagraph =
    kind === 'PARAGRAPH_ADDED' || (kind === 'MOVED' && before.length === 0);
  const isPointedAt = kind === 'COMMENT' || kind === 'FORMATTED';
  if (`${before}${removed}${added}${after}`.length === 0) return null;
  return (
    <StyledSentence>
      {before}
      {removed.length > 0 ? <del>{visible(removed)}</del> : null}
      {kind === 'MOVED' ? '\n' : null}
      {added.length === 0 ? null : isPointedAt ? (
        <mark>{added}</mark>
      ) : (
        <ins>{visible(isOwnParagraph ? added.trimEnd() : added)}</ins>
      )}
      {isOwnParagraph ? null : after}
    </StyledSentence>
  );
};
