import { BlockNoteEditor } from '@blocknote/core';

import { MANUSCRIPT_EDITOR_SCHEMA } from '@/local-db/research/components/editor/ManuscriptEditorSchema';
import {
  manuscriptBlocksToMarkdown,
  markdownToManuscriptBlocks,
} from '@/local-db/research/manuscript/manuscriptEditorContent';
import {
  canWrap,
  deletePassage,
  keepPassage,
  readWordsWhileOff,
  changePassage,
  wrapSelection,
} from '@/local-db/research/optional-passages/components/editOptionalPassage';
import {
  createOptionalPassageExtension,
  showGroupsInEditor,
  UNPRINTED_CLASS,
} from '@/local-db/research/optional-passages/components/optionalPassageExtension';
import { readDocumentPassages } from '@/local-db/research/optional-passages/components/optionalPassageRanges';

const openEditor = (markdown: string) => {
  const editor = BlockNoteEditor.create({
    schema: MANUSCRIPT_EDITOR_SCHEMA,
    extensions: [createOptionalPassageExtension()],
  });
  editor.mount(document.createElement('div'));
  editor.replaceBlocks(
    editor.document,
    markdownToManuscriptBlocks(editor, markdown, new Set()),
  );
  const find = (words: string) => {
    let found: { from: number; to: number } | undefined;
    editor.prosemirrorState.doc.descendants((node, position) => {
      const index = node.isText ? (node.text ?? '').indexOf(words) : -1;
      if (index >= 0) {
        found = {
          from: position + index,
          to: position + index + words.length,
        };
      }
    });
    if (found === undefined) throw new Error(`"${words}" is not there`);
    return found;
  };
  return {
    editor,
    find,
    dispatch: (
      transaction: Parameters<typeof editor.prosemirrorView.dispatch>[0],
    ) => editor.prosemirrorView.dispatch(transaction),
    read: () => manuscriptBlocksToMarkdown(editor, editor.document).trim(),
    dimmed: () =>
      [...editor.prosemirrorView.dom.querySelectorAll(`.${UNPRINTED_CLASS}`)]
        .map(({ textContent }) => textContent)
        .join('|'),
  };
};

const target = { group: 'sulfate', passage: 'limits' };

describe('editing optional passages in the section editor', () => {
  it('sets the selected words aside, as one step to undo', () => {
    const { editor, find, dispatch, read } = openEditor(
      'Before the limits apply here.',
    );
    dispatch(
      wrapSelection(editor.prosemirrorState, find('the limits'), target),
    );
    expect(read()).toBe(
      'Before [[option:sulfate/limits]][[with]]the limits[[/option]] apply here.',
    );
    editor.undo();
    expect(read()).toBe('Before the limits apply here.');
  });

  it('leaves the cursor after the passage, or on the words to replace', () => {
    const { editor, find, dispatch, read } = openEditor('Before it. After it.');
    dispatch(wrapSelection(editor.prosemirrorState, find('After it'), target));
    editor.insertInlineContent('!');
    expect(read()).toBe(
      'Before it. [[option:sulfate/limits]][[with]]After it[[/option]]!.',
    );
    const place = find('Before').to;
    dispatch(
      wrapSelection(
        editor.prosemirrorState,
        { from: place, to: place },
        { group: 'sulfate', passage: 'new' },
      ),
    );
    editor.insertInlineContent(' all of');
    expect(read()).toContain(
      'Before[[option:sulfate/new]][[with]] all of[[/option]] it.',
    );
  });

  it('spans paragraphs', () => {
    const { editor, find, dispatch, read } = openEditor(
      'One two.\n\nThree four.',
    );
    dispatch(
      wrapSelection(
        editor.prosemirrorState,
        { from: find('two').from, to: find('Three').to },
        target,
      ),
    );
    expect(read()).toBe(
      'One [[option:sulfate/limits]][[with]]two.\n\nThree[[/option]] four.',
    );
  });

  it('refuses a selection from one table cell into another', () => {
    const { editor, find } = openEditor('| A | B |\n| --- | --- |\n| c | d |');
    expect(
      canWrap(editor.prosemirrorState, {
        from: find('c').from,
        to: find('d').to,
      }),
    ).toBe(false);
    expect(canWrap(editor.prosemirrorState, find('c'))).toBe(true);
  });

  it('moves, keeps and deletes a passage', () => {
    const markdown = 'A [[option:sulfate/limits]]out[[with]]in[[/option]] end.';
    const change = (
      edit: (
        opened: ReturnType<typeof openEditor>,
        passage: ReturnType<typeof readDocumentPassages>['pairs'][number],
      ) => void,
    ) => {
      const opened = openEditor(markdown);
      const [passage] = readDocumentPassages(
        opened.editor.prosemirrorState.doc,
      ).pairs;
      edit(opened, passage);
      return opened.read();
    };
    expect(
      change(({ dispatch, editor }, passage) =>
        dispatch(
          changePassage(editor.prosemirrorState, passage, {
            group: 'other',
            passage: 'limits',
          }),
        ),
      ),
    ).toBe('A [[option:other/limits]]out[[with]]in[[/option]] end.');
    expect(
      change(({ dispatch, editor }, passage) =>
        dispatch(keepPassage(editor.prosemirrorState, passage)),
      ),
    ).toBe('A in end.');
    expect(
      change(({ dispatch, editor }, passage) =>
        dispatch(deletePassage(editor.prosemirrorState, passage)),
      ),
    ).toBe('A end.');
  });

  it('dims what does not print, and follows the groups', () => {
    const { editor, dimmed, read } = openEditor(
      'A [[option:sulfate/limits]]out[[with]]in[[/option]] end.',
    );
    const before = read();
    showGroupsInEditor(editor.prosemirrorView, () => false);
    expect(dimmed()).toBe('in');
    showGroupsInEditor(editor.prosemirrorView, () => true);
    expect(dimmed()).toBe('out');
    expect(read()).toBe(before);
  });

  it('sets the words that print in its place, as part of the same step', () => {
    const { editor, find, dispatch, read } = openEditor('Sorted by day here.');
    dispatch(
      wrapSelection(editor.prosemirrorState, find('by day'), {
        ...target,
        wordsWhileOff: 'by load',
      }),
    );
    expect(read()).toBe(
      'Sorted [[option:sulfate/limits]]by load[[with]]by day[[/option]] here.',
    );
    const passage = () =>
      readDocumentPassages(editor.prosemirrorState.doc).pairs[0];
    expect(readWordsWhileOff(editor.prosemirrorState.doc, passage())).toBe(
      'by load',
    );
    dispatch(
      changePassage(editor.prosemirrorState, passage(), {
        group: 'other',
        passage: 'days',
        wordsWhileOff: '',
      }),
    );
    expect(read()).toBe(
      'Sorted [[option:other/days]][[with]]by day[[/option]] here.',
    );
  });

  it('leaves words with more than plain text to be edited where they stand', () => {
    const { editor, dispatch, read } = openEditor(
      'A [[option:sulfate/a]]**bold** words[[with]]passage[[/option]].',
    );
    const [passage] = readDocumentPassages(editor.prosemirrorState.doc).pairs;
    expect(
      readWordsWhileOff(editor.prosemirrorState.doc, passage),
    ).toBeUndefined();
    dispatch(changePassage(editor.prosemirrorState, passage, target));
    expect(read()).toBe(
      'A [[option:sulfate/limits]]**bold** words[[with]]passage[[/option]].',
    );
  });
});
