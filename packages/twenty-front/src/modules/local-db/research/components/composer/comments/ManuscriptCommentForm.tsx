import { styled } from '@linaria/react';
import { type FormEvent, type KeyboardEvent, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { useAtomState } from '@/ui/utilities/state/jotai/hooks/useAtomState';

import { commentAuthorNameState } from './commentAuthorNameState';

type ManuscriptCommentFormProps = {
  label: string;
  submitLabel: string;
  onSubmit: (body: string, authorName: string) => Promise<boolean>;
  onCancel: () => void;
};

const StyledForm = styled.form`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};

  & label {
    color: ${themeCssVariables.font.color.secondary};
    display: flex;
    flex-direction: column;
    font-size: ${themeCssVariables.font.size.xs};
    gap: ${themeCssVariables.spacing[1]};
  }

  & textarea,
  & input {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    box-sizing: border-box;
    color: ${themeCssVariables.font.color.primary};
    font: inherit;
    font-size: ${themeCssVariables.font.size.sm};
    line-height: 1.5;
    padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
    resize: vertical;
    width: 100%;
  }
`;

const StyledButtons = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
`;

export const ManuscriptCommentForm = ({
  label,
  submitLabel,
  onSubmit,
  onCancel,
}: ManuscriptCommentFormProps) => {
  const [commentAuthorName, setCommentAuthorName] = useAtomState(
    commentAuthorNameState,
  );
  const [draftName, setDraftName] = useState(commentAuthorName);
  const [body, setBody] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [asksName] = useState(commentAuthorName.length === 0);
  const isReady = body.trim().length > 0 && draftName.trim().length > 0;

  const submit = async () => {
    if (!isReady || isSaving) return;
    setIsSaving(true);
    setCommentAuthorName(draftName.trim());
    const isSaved = await onSubmit(body, draftName.trim());
    if (!isSaved) setIsSaving(false);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === 'Escape') onCancel();
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <StyledForm
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void submit();
      }}
      onKeyDown={handleKeyDown}
    >
      <label>
        {label}
        <textarea
          value={body}
          rows={3}
          autoFocus
          onChange={(event) => setBody(event.target.value)}
        />
      </label>
      {asksName ? (
        <label>
          Your name, as others will see it in Word
          <input
            value={draftName}
            autoComplete="name"
            onChange={(event) => setDraftName(event.target.value)}
          />
        </label>
      ) : null}
      <StyledButtons>
        <Button
          type="submit"
          title={submitLabel}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={!isReady || isSaving}
        />
        <Button
          title="Cancel"
          variant="secondary"
          size="medium"
          onClick={onCancel}
        />
      </StyledButtons>
    </StyledForm>
  );
};
