import { styled } from '@linaria/react';
import { type ReactNode, useId } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchButton } from '@/local-db/research/components/interface/ResearchButton';
import { researchShownListsState } from '@/local-db/research/components/interface/researchShownListsState';
import { useAtomState } from '@/ui/utilities/state/jotai/hooks/useAtomState';

type ResearchShowMoreProps = {
  // Names the list while the browser tab is open, so it stays as it was left.
  id: string;
  // What it holds, with the number: "24 passed checks".
  what: string;
  isShownAtFirst?: boolean;
  // Only drawn while it shows.
  children: ReactNode;
};

const StyledShowMore = styled.div`
  align-items: flex-start;
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;

  /* Its words line up with the text around it. */
  & > button {
    margin-left: calc(-1px - ${themeCssVariables.spacing[2]});
  }
`;

const StyledContent = styled.div`
  align-self: stretch;
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
`;

// A long list with little news, behind a button that says what and how much.
// Never put an error or a warning in one.
export const ResearchShowMore = ({
  id,
  what,
  isShownAtFirst = false,
  children,
}: ResearchShowMoreProps) => {
  const contentId = useId();
  const [researchShownLists, setResearchShownLists] = useAtomState(
    researchShownListsState,
  );
  const isShown = researchShownLists[id] ?? isShownAtFirst;

  return (
    <StyledShowMore>
      <ResearchButton
        title={`${isShown ? 'Hide' : 'Show'} ${what}`}
        level="text"
        aria-expanded={isShown}
        aria-controls={isShown ? contentId : undefined}
        onClick={() =>
          setResearchShownLists((current) => ({ ...current, [id]: !isShown }))
        }
      />
      {isShown ? (
        <StyledContent id={contentId}>{children}</StyledContent>
      ) : null}
    </StyledShowMore>
  );
};
