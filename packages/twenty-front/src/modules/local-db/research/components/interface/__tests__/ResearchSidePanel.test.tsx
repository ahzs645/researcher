import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { IconSettings } from 'twenty-ui/display';

import { ResearchShowMore } from '@/local-db/research/components/interface/ResearchShowMore';
import { ResearchSidePanel } from '@/local-db/research/components/interface/ResearchSidePanel';
import { ResearchSidePanelButton } from '@/local-db/research/components/interface/ResearchSidePanelButton';
import { ResearchSidePanelLayout } from '@/local-db/research/components/interface/ResearchSidePanelLayout';

const Screen = () => {
  const [place, setPlace] = useState('');
  return (
    <ResearchSidePanelLayout>
      <ResearchSidePanelButton
        panelId="section"
        title="Section details"
        Icon={IconSettings}
      />
      <ResearchSidePanelButton
        panelId="figure"
        title="Figure details"
        Icon={IconSettings}
      />
      <p>Place: {place}</p>
      <ResearchSidePanel panelId="section" title="Section details">
        <input
          aria-label="Place"
          value={place}
          onChange={(event) => setPlace(event.target.value)}
        />
      </ResearchSidePanel>
      <ResearchSidePanel panelId="figure" title="Figure details">
        Its settings
      </ResearchSidePanel>
    </ResearchSidePanelLayout>
  );
};

const openPanel = (name: string) => {
  const button = screen.getByRole('button', { name });
  button.focus();
  fireEvent.click(button);
  return button;
};

describe('ResearchSidePanel', () => {
  it('takes the focus, and gives it back when Escape closes it', async () => {
    render(<Screen />);
    const button = openPanel('Section details');
    const panel = screen.getByRole('complementary', {
      name: 'Section details',
    });
    expect(panel).toHaveFocus();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(screen.queryByRole('complementary')).toBeNull();
    await waitFor(() => expect(button).toHaveFocus());
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('changes the screen beside it at once, and closes with its button', async () => {
    render(<Screen />);
    const button = openPanel('Section details');
    fireEvent.change(screen.getByLabelText('Place'), {
      target: { value: 'Supplement' },
    });
    expect(screen.getByText('Place: Supplement')).toBeVisible();
    fireEvent.click(
      screen.getByRole('button', { name: 'Close section details' }),
    );
    expect(screen.queryByRole('complementary')).toBeNull();
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('shows one panel at a time', () => {
    render(<Screen />);
    openPanel('Section details');
    openPanel('Figure details');
    expect(screen.getAllByRole('complementary')).toHaveLength(1);
    expect(screen.getByText('Its settings')).toBeVisible();
  });
});

describe('ResearchShowMore', () => {
  it('says how much there is, and stays as it was left', () => {
    const list = (
      <ResearchShowMore id="passed" what="24 passed checks">
        All of them
      </ResearchShowMore>
    );
    const { unmount } = render(list);
    expect(screen.queryByText('All of them')).toBeNull();
    const button = screen.getByRole('button', {
      name: 'Show 24 passed checks',
    });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(screen.getByText('All of them')).toBeVisible();
    unmount();
    render(list);
    expect(screen.getByText('All of them')).toBeVisible();
    fireEvent.click(
      screen.getByRole('button', { name: 'Hide 24 passed checks' }),
    );
    expect(screen.queryByText('All of them')).toBeNull();
  });
});
