import { useComponentsContext } from '@blocknote/react';

import { useOptionalPassageRequest } from '@/local-db/research/optional-passages/components/OptionalPassageRequestContext';

export const MakeOptionalButton = () => {
  const Components = useComponentsContext();
  const request = useOptionalPassageRequest();
  if (Components === undefined || request === null) return null;
  return (
    <Components.FormattingToolbar.Button
      className="bn-button"
      label="Make optional"
      mainTooltip="Make optional: print these words only while a group is on"
      onClick={request}
    >
      Make optional
    </Components.FormattingToolbar.Button>
  );
};
