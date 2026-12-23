import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { IconDotsVertical } from 'twenty-ui/display';

import { ResearchEmptyState } from '@/local-db/research/components/interface/ResearchEmptyState';
import { ResearchFormRow } from '@/local-db/research/components/interface/ResearchFormRow';
import { ResearchMenu } from '@/local-db/research/components/interface/ResearchMenu';
import { ResearchPageHeader } from '@/local-db/research/components/interface/ResearchPageHeader';
import { ResearchSection } from '@/local-db/research/components/interface/ResearchSection';
import { ResearchStatus } from '@/local-db/research/components/interface/ResearchStatus';
import {
  type ResearchTab,
  ResearchTabBar,
} from '@/local-db/research/components/interface/ResearchTabBar';
import { useIsMobile } from '@/ui/utilities/responsive/hooks/useIsMobile';

jest.mock('@/ui/utilities/responsive/hooks/useIsMobile', () => ({
  useIsMobile: jest.fn(() => false),
}));

const TABS: ResearchTab<'write' | 'assets' | 'export'>[] = [
  { id: 'write', title: 'Write', group: 'paper' },
  { id: 'assets', title: 'Assets', group: 'paper' },
  { id: 'export', title: 'Export', group: 'send' },
];

const TabsInUse = () => {
  const [activeTabId, setActiveTabId] =
    useState<(typeof TABS)[number]['id']>('write');
  return (
    <ResearchTabBar
      label="Paper"
      idPrefix="test"
      tabs={TABS}
      groupNames={{ paper: 'Paper', send: 'Send' }}
      activeTabId={activeTabId}
      onSelect={(tabId, options) => {
        setActiveTabId(tabId);
        options?.onSelected();
      }}
    />
  );
};

beforeEach(() => {
  jest.mocked(useIsMobile).mockReturnValue(false);
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    setTimeout(() => callback(0), 0);
    return 0;
  });
});

afterEach(() => jest.restoreAllMocks());

describe('ResearchPageHeader', () => {
  it('makes the title the heading and links back', () => {
    render(
      <MemoryRouter>
        <ResearchPageHeader
          title="A paper"
          back={{ title: 'All manuscripts', to: '/papers' }}
          status={<ResearchStatus kind="good">Saved</ResearchStatus>}
        />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'A paper' }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'All manuscripts' }),
    ).toHaveAttribute('href', '/papers');
    expect(screen.getByText('Saved')).toBeVisible();
  });
});

describe('ResearchTabBar', () => {
  it('moves through every group with the arrow keys and wraps around', async () => {
    render(<TabsInUse />);
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Write' }), {
      key: 'ArrowLeft',
    });
    const exportTab = screen.getByRole('tab', { name: 'Export' });
    expect(exportTab).toHaveAttribute('aria-selected', 'true');
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(exportTab).toHaveFocus();
    fireEvent.keyDown(exportTab, { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Write' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('keeps one tab in the tab order', () => {
    render(<TabsInUse />);
    expect(
      screen.getAllByRole('tab').map((tab) => tab.getAttribute('tabindex')),
    ).toEqual(['0', '-1', '-1']);
  });
});

describe('ResearchTabBar on a phone', () => {
  it('is one list, with the same groups', () => {
    jest.mocked(useIsMobile).mockReturnValue(true);
    render(<TabsInUse />);
    const list = screen.getByRole('combobox', { name: 'Paper' });
    expect(
      [...list.querySelectorAll('optgroup')].map(({ label }) => label),
    ).toEqual(['Paper', 'Send']);
    fireEvent.change(list, { target: { value: 'export' } });
    expect(list).toHaveValue('export');
    expect(screen.queryByRole('tab')).toBeNull();
  });
});

describe('ResearchMenu', () => {
  const renderMenu = () => {
    const onDuplicate = jest.fn();
    render(
      <MemoryRouter>
        <ResearchMenu
          title="More"
          items={[
            { id: 'duplicate', title: 'Duplicate', onSelect: onDuplicate },
            { id: 'off', title: 'Off', disabled: true, onSelect: jest.fn() },
            { id: 'record', title: 'Record details', to: '/record' },
          ]}
        />
      </MemoryRouter>,
    );
    const trigger = screen.getByRole('button', { name: 'More' });
    fireEvent.click(trigger);
    return { onDuplicate, trigger };
  };

  it('opens on its first action, skips what is off, and closes with Escape', () => {
    const { trigger } = renderMenu();
    const duplicate = screen.getByRole('menuitem', { name: 'Duplicate' });
    expect(duplicate).toHaveFocus();
    fireEvent.keyDown(duplicate, { key: 'ArrowDown' });
    expect(
      screen.getByRole('menuitem', { name: 'Record details' }),
    ).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('runs an action, closes, and returns the focus', () => {
    const { onDuplicate, trigger } = renderMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    expect(onDuplicate).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('closes when something else is pressed', () => {
    renderMenu();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('marks the choice that is in use', () => {
    render(
      <ResearchMenu
        title="Switch paper"
        items={[
          { id: 'one', title: 'One', isSelected: false, onSelect: jest.fn() },
          { id: 'two', title: 'Two', isSelected: true, onSelect: jest.fn() },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Switch paper' }));
    const second = screen.getByRole('menuitemradio', { name: 'Two' });
    expect(second).toHaveAttribute('aria-checked', 'true');
    expect(second).toHaveFocus();
  });
});

describe('ResearchMenu with something that deletes', () => {
  it('puts it below a line, and an icon still has a name', () => {
    render(
      <ResearchMenu
        title="More actions"
        ariaLabel="More actions for Fig. 1"
        Icon={IconDotsVertical}
        isIconOnly
        items={[
          { id: 'up', title: 'Move up', onSelect: jest.fn() },
          {
            id: 'delete',
            title: 'Delete',
            isDanger: true,
            onSelect: jest.fn(),
          },
        ]}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'More actions for Fig. 1' }),
    );
    expect(screen.getByRole('separator').nextElementSibling).toBe(
      screen.getByRole('menuitem', { name: 'Delete' }),
    );
  });
});

describe('the smaller parts', () => {
  it('names a section by its title', () => {
    render(<ResearchSection title="Backup">Text</ResearchSection>);
    expect(screen.getByRole('region', { name: 'Backup' })).toBeVisible();
  });

  it('names a field by its label', () => {
    render(
      <ResearchFormRow label="Caption" hint="Printed under the figure.">
        <input />
      </ResearchFormRow>,
    );
    expect(screen.getByLabelText(/^Caption/)).toBeVisible();
  });

  it('reads a status out only when asked to', () => {
    render(
      <>
        <ResearchStatus kind="busy" isLive>
          Saving…
        </ResearchStatus>
        <ResearchStatus kind="note">Three figures</ResearchStatus>
      </>,
    );
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('says what to do first when there is nothing yet', () => {
    render(
      <ResearchEmptyState title="No papers yet">
        Import a document.
      </ResearchEmptyState>,
    );
    expect(screen.getByText('Import a document.')).toBeVisible();
  });
});
