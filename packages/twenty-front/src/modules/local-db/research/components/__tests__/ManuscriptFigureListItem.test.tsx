import { fireEvent, render, screen } from '@testing-library/react';

import { ManuscriptFigureListItem } from '@/local-db/research/components/ManuscriptFigureListItem';
import { type NumberedFigure } from '@/local-db/research/manuscript/manuscriptTypes';

jest.mock(
  '@/local-db/research/components/ManuscriptFigureExpandedEditor',
  () => ({ ManuscriptFigureExpandedEditor: () => <p>Editor</p> }),
);

const chooseMore = (action: string) => {
  fireEvent.click(
    screen.getByRole('button', { name: 'More actions for Fig. 1' }),
  );
  fireEvent.click(
    screen.getByRole('menuitem', { name: new RegExp(`^${action}`) }),
  );
};

const renderItem = (
  figure: Partial<NumberedFigure>,
  problems: string[] = [],
) => {
  const calls = {
    onCopyReference: jest.fn(),
    onCopyPlacement: jest.fn(),
    onDelete: jest.fn(),
    onMove: jest.fn(),
    onToggle: jest.fn(),
    onSelectSection: jest.fn(),
  };
  render(
    <ManuscriptFigureListItem
      figure={{
        id: 'one',
        refKey: 'curve',
        number: '1',
        label: 'Fig. 1',
        crossRefLabel: 'Fig. 1',
        assetKind: 'FIGURE',
        imageSource: 'NONE',
        sectionId: 'results',
        ...figure,
      }}
      title="A curve"
      problems={problems}
      sections={[{ id: 'results', name: 'Results' }]}
      peerIndex={0}
      peerCount={2}
      isAdding={false}
      isExpanded={false}
      tableStyle="ACADEMIC"
      style={{}}
      onDelete={calls.onDelete}
      onPersist={jest.fn()}
      onPlotTable={jest.fn()}
      onReplaceImage={jest.fn()}
      onChangeReferenceKey={jest.fn()}
      onFigureStyleChange={jest.fn()}
      onCopyReference={calls.onCopyReference}
      onCopyPlacement={calls.onCopyPlacement}
      onMove={calls.onMove}
      onToggle={calls.onToggle}
      onSelectSection={calls.onSelectSection}
    />,
  );
  return calls;
};

describe('ManuscriptFigureListItem', () => {
  it('offers every quick action by name', () => {
    const calls = renderItem({});
    fireEvent.click(
      screen.getByRole('button', { name: 'Copy the reference to Fig. 1' }),
    );
    expect(calls.onCopyReference).toHaveBeenCalledTimes(1);
    chooseMore('Move up');
    expect(calls.onMove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move down' }));
    expect(calls.onMove).toHaveBeenCalledWith(1);
    chooseMore('Copy placement linker');
    expect(calls.onCopyPlacement).toHaveBeenCalledTimes(1);
    chooseMore('Delete');
    expect(calls.onDelete).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    expect(calls.onSelectSection).toHaveBeenCalledWith('results');
    expect(calls.onToggle).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Fig. 1 A curve' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Fig. 1' }));
    expect(calls.onToggle).toHaveBeenCalledTimes(2);
  });

  it('names what is still missing', () => {
    renderItem({}, ['No image yet', 'Not mentioned in the text']);
    expect(
      screen.getByText('No image yet · Not mentioned in the text'),
    ).toBeVisible();
  });

  it('does not miss an image of an equation', () => {
    renderItem({ assetKind: 'EQUATION', equationLatex: 'x' });
    expect(screen.queryByText(/No image/)).toBeNull();
    expect(screen.getAllByText('Equation').length).toBeGreaterThan(0);
  });
});
