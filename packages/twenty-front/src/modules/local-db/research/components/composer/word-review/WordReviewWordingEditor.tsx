import { styled } from '@linaria/react';
import { type KeyboardEvent, useId, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

type WordReviewWordingEditorProps = {
  initialText: string;
  submitLabel: string;
  onSubmit: (text: string) => void;
  onCancel: () => void;
};

const StyledEditor = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};

  & label {
    color: ${themeCssVariables.font.color.secondary};
    font-size: ${themeCssVariables.font.size.xs};
  }

  & textarea {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    box-sizing: border-box;
    color: ${themeCssVariables.font.color.primary};
    font: inherit;
    font-size: ${themeCssVariables.font.size.md};
    line-height: 1.5;
    padding: ${themeCssVariables.spacing[2]};
    resize: vertical;
    width: 100%;
  }
`;

const StyledButtons = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

export const WordReviewWordingEditor = ({
  initialText,
  submitLabel,
  onSubmit,
  onCancel,
}: WordReviewWordingEditorProps) => {
  const [text, setText] = useState(initialText);
  const id = useId();

  const handleKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === 'Escape') onCancel();
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      onSubmit(text);
    }
  };

  return (
    <StyledEditor>
      <label htmlFor={id}>
        Your wording, as it is written in the paper. Leave signs like [@…] and
        [#…] as they are: they are your live citations and figure numbers.
      </label>
      <textarea
        id={id}
        value={text}
        rows={Math.min(10, Math.max(2, Math.ceil(text.length / 70)))}
        autoFocus
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      <StyledButtons>
        <Button
          title={submitLabel}
          variant="primary"
          accent="blue"
          size="medium"
          onClick={() => onSubmit(text)}
        />
        <Button
          title="Cancel"
          variant="secondary"
          size="medium"
          onClick={onCancel}
        />
      </StyledButtons>
    </StyledEditor>
  );
};
