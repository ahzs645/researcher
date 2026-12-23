import { BlockNoteView } from '@blocknote/mantine';
import {
  FormattingToolbarController,
  SuggestionMenuController,
  useCreateBlockNote,
} from '@blocknote/react';
import { styled } from '@linaria/react';
import { useContext, useEffect, useRef, useState, type Ref } from 'react';
import { ThemeContext, themeCssVariables } from 'twenty-ui/theme-constants';

import { ManuscriptEditorContextProvider } from '@/local-db/research/components/editor/ManuscriptEditorContext';
import { useSectionAutosave } from '@/local-db/research/components/editor/useSectionAutosave';
import { ManuscriptEditorPopover } from '@/local-db/research/components/editor/ManuscriptEditorPopover';
import {
  ManuscriptCrossRefPicker,
  ManuscriptReferencePicker,
} from '@/local-db/research/components/editor/ManuscriptEditorPickers';
import { ManuscriptFormattingToolbar } from '@/local-db/research/components/editor/ManuscriptFormattingToolbar';
import { MANUSCRIPT_EDITOR_SCHEMA } from '@/local-db/research/components/editor/ManuscriptEditorSchema';
import {
  getManuscriptReferenceSuggestionItems,
  getManuscriptSlashMenuItems,
} from '@/local-db/research/components/editor/manuscriptEditorSuggestionMenus';
import { NamedValuePicker } from '@/local-db/research/linked-data/components/NamedValuePicker';
import { MakeOptionalPopover } from '@/local-db/research/optional-passages/components/MakeOptionalPopover';
import { OptionalPassageRequestProvider } from '@/local-db/research/optional-passages/components/OptionalPassageRequestContext';
import {
  createOptionalPassageExtension,
  UNPRINTED_CLASS,
} from '@/local-db/research/optional-passages/components/optionalPassageExtension';
import { ShowGroupsEffect } from '@/local-db/research/optional-passages/components/ShowGroupsEffect';
import { referenceKeyOf } from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  type FigureLike,
  type JournalStyle,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

import '@blocknote/core/fonts/inter.css';
import '@blocknote/mantine/style.css';
import 'katex/dist/katex.min.css';

// WYSIWYG section editor. BlockNote is the editing surface (a true block-based
// WYSIWYG with native image blocks), but Markdown stays the persisted source of
// truth — so the numbering / cross-ref / citation / export logic all keep
// operating on plain Markdown. The editor is mounted per-section (the parent
// supplies a `key`) and round-trips Markdown ⇄ blocks.
//
type ManuscriptSectionEditorProps = {
  citationKeys: string[];
  containerRef?: Ref<HTMLDivElement>;
  figures: FigureLike[];
  initialMarkdown: string;
  minimumHeight?: number;
  onPersist: (markdown: string) => void | Promise<void>;
  onPersistError?: () => void;
  onReady?: () => void;
  references: ReferenceLike[];
  readonly?: boolean;
  // The stored section, so changes made to it in another tab are noticed.
  sectionId?: string;
  sections?: SectionLike[];
  style: JournalStyle;
};

const StyledEditorShell = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  box-sizing: border-box;
  min-height: 320px;
  padding: ${themeCssVariables.spacing[2]};
  position: relative;

  & .bn-editor {
    color: ${themeCssVariables.font.color.primary};
    font-size: 14px;
  }

  & .${UNPRINTED_CLASS} {
    opacity: 0.5;
  }
`;

const StyledInsertionPopoverAnchor = styled.div`
  left: ${themeCssVariables.spacing[4]};
  position: absolute;
  top: ${themeCssVariables.spacing[6]};
  z-index: 20;
`;

export const ManuscriptSectionEditor = ({
  citationKeys,
  containerRef,
  figures,
  initialMarkdown,
  minimumHeight,
  onPersist,
  onPersistError,
  onReady,
  references,
  readonly = false,
  sectionId,
  sections,
  style,
}: ManuscriptSectionEditorProps) => {
  const { colorScheme } = useContext(ThemeContext);
  const [extensions] = useState(() => [createOptionalPassageExtension()]);
  const editor = useCreateBlockNote({
    schema: MANUSCRIPT_EDITOR_SCHEMA,
    extensions,
  });
  const insertionPickerAnchorRef = useRef<HTMLDivElement>(null);
  const [insertionPicker, setInsertionPicker] = useState<
    'citation' | 'crossReference' | 'asset' | 'number' | null
  >(null);
  const [isMakingOptional, setIsMakingOptional] = useState(false);
  const { handleChange } = useSectionAutosave({
    citationKeys: references.map(referenceKeyOf),
    editor,
    initialMarkdown,
    onPersist,
    onPersistError,
    sectionId,
  });

  useEffect(() => {
    const animationFrameId = requestAnimationFrame(() => onReady?.());
    return () => cancelAnimationFrame(animationFrameId);
    // Mount-once: the parent remounts via `key` when the section changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ManuscriptEditorContextProvider
      citationKeys={citationKeys}
      figures={figures}
      references={references}
      sections={sections}
      style={style}
    >
      <StyledEditorShell
        ref={containerRef}
        style={
          minimumHeight === undefined ? undefined : { minHeight: minimumHeight }
        }
      >
        <BlockNoteView
          editor={editor}
          editable={!readonly}
          formattingToolbar={false}
          slashMenu={false}
          theme={colorScheme === 'light' ? 'light' : 'dark'}
          onChange={handleChange}
        >
          <OptionalPassageRequestProvider
            value={readonly ? null : () => setIsMakingOptional(true)}
          >
            <FormattingToolbarController
              formattingToolbar={ManuscriptFormattingToolbar}
            />
          </OptionalPassageRequestProvider>
          <SuggestionMenuController
            triggerCharacter="/"
            getItems={async (query) =>
              getManuscriptSlashMenuItems(
                editor,
                () => setInsertionPicker('citation'),
                () => setInsertionPicker('crossReference'),
                () => setInsertionPicker('asset'),
                () => setInsertionPicker('number'),
                () => setIsMakingOptional(true),
                query,
              )
            }
          />
          <SuggestionMenuController
            triggerCharacter="@"
            getItems={async (query) =>
              getManuscriptReferenceSuggestionItems(editor, references, query)
            }
          />
        </BlockNoteView>
        <ShowGroupsEffect editor={editor} />
        {isMakingOptional ? (
          <MakeOptionalPopover
            editor={editor}
            onClose={() => setIsMakingOptional(false)}
          />
        ) : null}
        {insertionPicker !== null ? (
          <StyledInsertionPopoverAnchor ref={insertionPickerAnchorRef}>
            <ManuscriptEditorPopover
              anchorRef={insertionPickerAnchorRef}
              onClose={() => setInsertionPicker(null)}
            >
              {insertionPicker === 'citation' ? (
                <ManuscriptReferencePicker
                  onSelect={(citationKey) => {
                    editor.insertInlineContent([
                      { type: 'citation', props: { citationKey } },
                      ' ',
                    ]);
                    setInsertionPicker(null);
                  }}
                />
              ) : insertionPicker === 'number' ? (
                <NamedValuePicker
                  onSelect={(name) => {
                    setInsertionPicker(null);
                    editor.insertInlineContent([
                      {
                        type: 'namedValue',
                        props: { name, bold: false, italic: false },
                      },
                    ]);
                    editor.focus();
                  }}
                />
              ) : (
                <ManuscriptCrossRefPicker
                  showsSections={insertionPicker === 'crossReference'}
                  onSelect={(refKey) => {
                    if (insertionPicker === 'asset') {
                      const block = editor.getTextCursorPosition().block;
                      editor.updateBlock(block, {
                        type: 'assetPlacement',
                        props: { refKey },
                      });
                    } else {
                      editor.insertInlineContent([
                        { type: 'crossRef', props: { refKey } },
                        ' ',
                      ]);
                    }
                    setInsertionPicker(null);
                  }}
                />
              )}
            </ManuscriptEditorPopover>
          </StyledInsertionPopoverAnchor>
        ) : null}
      </StyledEditorShell>
    </ManuscriptEditorContextProvider>
  );
};
