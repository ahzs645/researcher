import { type ChangeEvent, useRef } from 'react';
import { IconUpload } from 'twenty-ui/display';

import { ResearchButton } from '@/local-db/research/components/interface/ResearchButton';

type ResearchFileButtonProps = {
  title: string;
  accept?: string;
  disabled?: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
};

// Chooses a file, in place of the button that each browser draws differently.
export const ResearchFileButton = ({
  title,
  accept,
  disabled,
  onChange,
}: ResearchFileButtonProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <ResearchButton
        title={title}
        Icon={IconUpload}
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      />
      <input
        ref={inputRef}
        type="file"
        aria-label={title}
        accept={accept}
        disabled={disabled}
        hidden
        onChange={onChange}
      />
    </>
  );
};
