import { styled } from '@linaria/react';
import { type KeyboardEvent } from 'react';
import { TabButton } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchSelect } from '@/local-db/research/components/interface/ResearchSelect';
import { useIsMobile } from '@/ui/utilities/responsive/hooks/useIsMobile';

export type ResearchTab<TabId extends string> = {
  id: TabId;
  title: string;
  // Tabs with the same group stand together, below the name of the group.
  group: string;
};

type ResearchTabBarProps<TabId extends string> = {
  label: string;
  // Each tab controls the panel `<idPrefix>-<tab id>-panel`.
  idPrefix: string;
  tabs: ResearchTab<TabId>[];
  // What each group is called on the screen, by its id.
  groupNames: Record<string, string>;
  activeTabId: TabId;
  onSelect: (tabId: TabId, options?: { onSelected: () => void }) => void;
};

const StyledTabBar = styled.div`
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  column-gap: ${themeCssVariables.spacing[6]};
  display: flex;
  flex-wrap: wrap;
  row-gap: ${themeCssVariables.spacing[2]};
  user-select: none;

  & [role='tab'] {
    color: ${themeCssVariables.font.color.secondary};
  }

  & [role='tab'][aria-selected='true'] {
    box-shadow: inset 0 -2px 0 ${themeCssVariables.font.color.primary};
    color: ${themeCssVariables.font.color.primary};
    font-weight: ${themeCssVariables.font.weight.semiBold};
  }

  /* Outside the tab, the ring would be cut off by the row below. */
  & [role='tab']:focus-visible {
    outline-offset: -2px;
  }
`;

const StyledGroup = styled.div`
  display: flex;
  flex-direction: column;
`;

const StyledGroupName = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
  padding: 0 ${themeCssVariables.spacing[2]};
`;

const StyledTabs = styled.div`
  display: flex;
  flex-wrap: wrap;
`;

const NEXT_INDEX: Record<string, (index: number, count: number) => number> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_index, count) => count - 1,
};

export const ResearchTabBar = <TabId extends string>({
  label,
  idPrefix,
  tabs,
  groupNames,
  activeTabId,
  onSelect,
}: ResearchTabBarProps<TabId>) => {
  const isMobile = useIsMobile();
  const groups = [...new Set(tabs.map((tab) => tab.group))].map((group) => ({
    group,
    name: groupNames[group] ?? group,
    tabs: tabs.filter((tab) => tab.group === group),
  }));

  // Eleven tabs take three rows of a phone. One list takes one.
  if (isMobile) {
    return (
      <ResearchSelect
        isFullWidth
        aria-label={label}
        value={activeTabId}
        onChange={(event) => {
          const chosen = tabs.find((tab) => tab.id === event.target.value);
          if (chosen !== undefined) onSelect(chosen.id);
        }}
      >
        {groups.map((group) => (
          <optgroup key={group.group} label={group.name}>
            {group.tabs.map((tab) => (
              <option key={tab.id} value={tab.id}>
                {tab.title}
              </option>
            ))}
          </optgroup>
        ))}
      </ResearchSelect>
    );
  }

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    tabId: TabId,
  ) => {
    const findNext = NEXT_INDEX[event.key];
    if (findNext === undefined) return;
    event.preventDefault();
    const index = tabs.findIndex((tab) => tab.id === tabId);
    const nextTab = tabs[findNext(index, tabs.length)];
    onSelect(nextTab.id, {
      onSelected: () =>
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLButtonElement>(
              `#tab-${idPrefix}-${nextTab.id} button`,
            )
            ?.focus(),
        ),
    });
  };

  return (
    <StyledTabBar role="tablist" aria-label={label}>
      {groups.map((group) => (
        <StyledGroup key={group.group}>
          <StyledGroupName aria-hidden>{group.name}</StyledGroupName>
          <StyledTabs role="group" aria-label={group.name}>
            {group.tabs.map((tab) => (
              <TabButton
                key={tab.id}
                id={`${idPrefix}-${tab.id}`}
                title={tab.title}
                active={activeTabId === tab.id}
                role="tab"
                ariaSelected={activeTabId === tab.id}
                ariaControls={`${idPrefix}-${tab.id}-panel`}
                tabIndex={activeTabId === tab.id ? 0 : -1}
                onKeyDown={(event) => handleKeyDown(event, tab.id)}
                onClick={() => onSelect(tab.id)}
              />
            ))}
          </StyledTabs>
        </StyledGroup>
      ))}
    </StyledTabBar>
  );
};
