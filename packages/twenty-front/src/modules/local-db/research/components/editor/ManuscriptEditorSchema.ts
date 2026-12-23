import {
  BlockNoteSchema,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  defaultStyleSpecs,
} from '@blocknote/core';

import {
  Citation,
  CrossRef,
  InlineEquation,
  Note,
} from '@/local-db/research/components/editor/ManuscriptEditorNodes';
import { DisplayEquation } from '@/local-db/research/components/editor/ManuscriptDisplayEquation';
import { AssetPlacement } from '@/local-db/research/components/editor/ManuscriptAssetPlacement';
import {
  Subscript,
  Superscript,
} from '@/local-db/research/components/editor/manuscriptScriptStyles';
import { NamedValue } from '@/local-db/research/linked-data/components/NamedValueNode';
import { OptionMark } from '@/local-db/research/optional-passages/components/OptionMarkNode';
import { MermaidDiagram } from '@/local-db/research/components/editor/ManuscriptMermaidDiagram';

export const MANUSCRIPT_EDITOR_SCHEMA = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    displayEquation: DisplayEquation(),
    assetPlacement: AssetPlacement(),
    mermaidDiagram: MermaidDiagram(),
  },
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    inlineEquation: InlineEquation,
    citation: Citation,
    crossRef: CrossRef,
    note: Note,
    namedValue: NamedValue,
    optionMark: OptionMark,
  },
  styleSpecs: {
    ...defaultStyleSpecs,
    superscript: Superscript,
    subscript: Subscript,
  },
});

export type ManuscriptEditor = typeof MANUSCRIPT_EDITOR_SCHEMA.BlockNoteEditor;
