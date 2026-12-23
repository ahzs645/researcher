import { act, fireEvent, render, screen } from '@testing-library/react';
import { createElement as mockCreateElement, type ReactNode } from 'react';

import {
  ManuscriptSaveStatusProvider,
  useManuscriptSaveState,
} from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { ManuscriptSectionEditor } from '@/local-db/research/components/ManuscriptSectionEditor';

let mockText = '';
const mockEditor = {
  blocksToMarkdownLossy: jest.fn(() => mockText),
  document: [{ id: 'block-id' }],
  insertInlineContent: jest.fn(),
  replaceBlocks: jest.fn(() => {
    mockText = 'as loaded';
  }),
  tryParseMarkdownToBlocks: jest.fn(() => [{ id: 'block-id' }]),
};

jest.mock('@blocknote/react', () => ({
  FormattingToolbarController: () => null,
  SuggestionMenuController: () => null,
  useCreateBlockNote: () => mockEditor,
}));
jest.mock('@blocknote/mantine', () => ({
  BlockNoteView: ({
    children,
    onChange,
  }: {
    children: ReactNode;
    onChange: () => void;
  }) =>
    mockCreateElement(
      'button',
      {
        type: 'button',
        onClick: () => {
          mockText = mockText === 'as loaded' ? 'edited' : `${mockText}+`;
          onChange();
        },
      },
      children,
      'Edit section',
    ),
}));
jest.mock('@/ui/feedback/snack-bar-manager/hooks/useSnackBar', () => ({
  useSnackBar: () => ({ enqueueInfoSnackBar: jest.fn() }),
}));
jest.mock(
  '@/local-db/research/components/editor/ManuscriptEditorContext',
  () => ({
    ManuscriptEditorContextProvider: ({ children }: { children: ReactNode }) =>
      children,
  }),
);
jest.mock(
  '@/local-db/research/components/editor/ManuscriptEditorPopover',
  () => ({ ManuscriptEditorPopover: () => null }),
);
jest.mock(
  '@/local-db/research/components/editor/ManuscriptEditorPickers',
  () => ({ ManuscriptReferencePicker: () => null }),
);
jest.mock(
  '@/local-db/research/components/editor/ManuscriptEditorSchema',
  () => ({ MANUSCRIPT_EDITOR_SCHEMA: {} }),
);
jest.mock(
  '@/local-db/research/optional-passages/components/ShowGroupsEffect',
  () => ({ ShowGroupsEffect: () => null }),
);
jest.mock(
  '@/local-db/research/components/editor/ManuscriptFormattingToolbar',
  () => ({ ManuscriptFormattingToolbar: () => null }),
);
jest.mock(
  '@/local-db/research/components/editor/manuscriptEditorSuggestionMenus',
  () => ({
    getManuscriptReferenceSuggestionItems: jest.fn(() => []),
    getManuscriptSlashMenuItems: jest.fn(() => []),
  }),
);

const editorProps = {
  citationKeys: [],
  figures: [],
  initialMarkdown: 'Initial markdown',
  references: [],
  style: {},
};

describe('ManuscriptSectionEditor', () => {
  it('flushes a pending edit to the old section when its keyed editor unmounts', () => {
    const persistOldSection = jest.fn();
    const persistNewSection = jest.fn();
    const { rerender } = render(
      <ManuscriptSectionEditor
        key="old-section"
        citationKeys={editorProps.citationKeys}
        figures={editorProps.figures}
        initialMarkdown={editorProps.initialMarkdown}
        onPersist={persistOldSection}
        references={editorProps.references}
        style={editorProps.style}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit section' }));
    rerender(
      <ManuscriptSectionEditor
        key="new-section"
        citationKeys={editorProps.citationKeys}
        figures={editorProps.figures}
        initialMarkdown={editorProps.initialMarkdown}
        onPersist={persistNewSection}
        references={editorProps.references}
        style={editorProps.style}
      />,
    );

    expect(persistOldSection).toHaveBeenCalledWith('edited');
    expect(persistNewSection).not.toHaveBeenCalled();
  });

  describe('while typing', () => {
    const SaveState = () => <output>{useManuscriptSaveState()}</output>;
    const shownState = () => screen.getByRole('status').textContent;
    const type = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Edit section' }));
    const renderEditor = (onPersist: (markdown: string) => Promise<void>) =>
      render(
        <ManuscriptSaveStatusProvider>
          <SaveState />
          <ManuscriptSectionEditor
            citationKeys={editorProps.citationKeys}
            figures={editorProps.figures}
            initialMarkdown={editorProps.initialMarkdown}
            onPersist={onPersist}
            references={editorProps.references}
            style={editorProps.style}
          />
        </ManuscriptSaveStatusProvider>,
      );
    const advance = (milliseconds: number) =>
      act(async () => {
        await jest.advanceTimersByTimeAsync(milliseconds);
      });

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('says unsaved at once and saved only when it is stored', async () => {
      const persist = jest.fn(async () => undefined);
      renderEditor(persist);
      expect(shownState()).toBe('saved');
      type();
      expect(shownState()).toBe('unsaved');
      expect(persist).not.toHaveBeenCalled();
      await advance(900);
      expect(persist).toHaveBeenCalledTimes(1);
      expect(shownState()).toBe('saved');
    });

    it('saves every few seconds when the typing never stops', async () => {
      const persist = jest.fn(async () => undefined);
      renderEditor(persist);
      for (let elapsed = 0; elapsed < 7000; elapsed += 200) {
        type();
        await advance(200);
      }
      expect(persist.mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    it('saves when the tab is hidden', async () => {
      const persist = jest.fn(async () => undefined);
      renderEditor(persist);
      type();
      const visibility = jest
        .spyOn(document, 'visibilityState', 'get')
        .mockReturnValue('hidden');
      fireEvent(document, new Event('visibilitychange'));
      visibility.mockRestore();
      expect(persist).toHaveBeenCalledWith('edited');
      await advance(0);
      expect(shownState()).toBe('saved');
    });

    it('warns and saves when the page closes with unsaved text', async () => {
      const persist = jest.fn(async () => undefined);
      renderEditor(persist);
      expect(
        fireEvent(window, new Event('beforeunload', { cancelable: true })),
      ).toBe(true);
      type();
      expect(
        fireEvent(window, new Event('beforeunload', { cancelable: true })),
      ).toBe(false);
      expect(persist).toHaveBeenCalledWith('edited');
      await advance(0);
    });

    it('says that a save failed until the text is stored', async () => {
      const persist = jest
        .fn<Promise<void>, [string]>()
        .mockRejectedValueOnce(new Error('full'))
        .mockResolvedValue(undefined);
      renderEditor(persist);
      type();
      await advance(900);
      expect(shownState()).toBe('failed');
      type();
      await advance(900);
      expect(persist).toHaveBeenLastCalledWith('edited+');
      expect(shownState()).toBe('saved');
    });
  });
});
