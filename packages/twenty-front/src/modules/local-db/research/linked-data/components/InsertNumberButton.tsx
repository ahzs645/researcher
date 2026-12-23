import { useRef, useState } from 'react';
import { Button } from 'twenty-ui/input';

import { ManuscriptEditorPopover } from '@/local-db/research/components/editor/ManuscriptEditorPopover';
import { NamedValuePicker } from '@/local-db/research/linked-data/components/NamedValuePicker';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { namedValueToken } from '@/local-db/research/paper-text/fillNamedValues';

type InsertNumberButtonProps = {
  disabled?: boolean;
  onInsert: (token: string) => void;
};

// Puts a number of the paper in a plain text field. Shown only where there is
// a paper to take numbers from.
export const InsertNumberButton = ({
  disabled = false,
  onInsert,
}: InsertNumberButtonProps) => {
  const { manuscriptId, text } = usePaperData();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  if (manuscriptId === '' || text.values.length === 0) return null;
  return (
    <span ref={anchorRef}>
      <Button
        title="Insert a number"
        variant="tertiary"
        size="small"
        disabled={disabled}
        onClick={() => setIsOpen((current) => !current)}
      />
      {isOpen ? (
        <ManuscriptEditorPopover
          anchorRef={anchorRef}
          onClose={() => setIsOpen(false)}
        >
          <NamedValuePicker
            onSelect={(name) => {
              setIsOpen(false);
              onInsert(namedValueToken(name));
            }}
          />
        </ManuscriptEditorPopover>
      ) : null}
    </span>
  );
};
