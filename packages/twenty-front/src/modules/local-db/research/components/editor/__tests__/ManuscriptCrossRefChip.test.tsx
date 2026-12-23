import { render, screen } from '@testing-library/react';

import { ManuscriptEditorContextProvider } from '@/local-db/research/components/editor/ManuscriptEditorContext';
import { ManuscriptCrossRefChip } from '@/local-db/research/components/editor/ManuscriptEditorNodes';
import { PaperDataProvider } from '@/local-db/research/linked-data/components/PaperDataContext';
import { type SectionLike } from '@/local-db/research/manuscript/manuscriptTypes';

jest.mock('@blocknote/react', () => ({
  createReactInlineContentSpec: (config: unknown, implementation: unknown) => ({
    config,
    implementation,
  }),
}));

const SECTIONS: SectionLike[] = [
  { id: 'a', name: 'Methods', content: 'Words.', orderIndex: 0 },
  {
    id: 'b',
    name: 'Second instrument',
    content: 'Words.',
    optionalGroup: 'aside',
    orderIndex: 1,
  },
  { id: 'c', name: 'Results', content: 'Words.', orderIndex: 2 },
];
const STYLE = { sectionNumbering: true };

const renderChips = (isOn: boolean) =>
  render(
    <PaperDataProvider
      manuscript={{
        id: 'paper',
        optionalGroups: JSON.stringify([
          { key: 'aside', name: 'Set aside', isOn },
        ]),
      }}
      sections={SECTIONS}
      figures={[]}
      references={[]}
      datasets={{ all: [], used: [] }}
      style={STYLE}
    >
      <ManuscriptEditorContextProvider
        citationKeys={[]}
        figures={[]}
        references={[]}
        sections={SECTIONS}
        style={STYLE}
      >
        <ManuscriptCrossRefChip refKey="sec:results" onSave={jest.fn()} />
        <ManuscriptCrossRefChip
          refKey="sec:second-instrument"
          onSave={jest.fn()}
        />
      </ManuscriptEditorContextProvider>
    </PaperDataProvider>,
  );

const chip = (key: string) =>
  screen.getByRole('button', { name: `Edit cross-reference sec:${key}` });

it('shows the numbers sections print with, and warns of one that is off', () => {
  const { unmount } = renderChips(false);
  expect(chip('results')).toHaveTextContent('Section 2');
  expect(chip('second-instrument')).toHaveTextContent(
    '[#sec:second-instrument]',
  );
  expect(chip('second-instrument')).toHaveAttribute(
    'title',
    expect.stringContaining('switched off'),
  );
  unmount();

  renderChips(true);
  expect(chip('results')).toHaveTextContent('Section 3');
  expect(chip('second-instrument')).toHaveTextContent('Section 2');
  expect(chip('second-instrument')).not.toHaveAttribute('title');
});
