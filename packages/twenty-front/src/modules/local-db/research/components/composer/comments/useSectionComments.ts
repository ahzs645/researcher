import { type RefObject, useState } from 'react';

import { usePaperComments } from '@/local-db/research/components/composer/word-review/usePaperComments';
import { type EditorSelection } from '@/local-db/research/components/editor/readEditorSelection';
import { useResearchSidePanel } from '@/local-db/research/components/interface/useResearchSidePanel';
import { isResearchHistoryAvailable } from '@/local-db/research/history/researchHistoryWorkspace';
import { type SectionLike } from '@/local-db/research/manuscript/manuscriptTypes';
import { findPassage } from '@/local-db/research/word-review/comments/commentAnchors';

import {
  COMMENTS_PANEL_ID,
  type CommentDraft,
} from './ManuscriptCommentsPanel';
import { type CommentThread } from './paperCommentThreads';
import { selectPassage } from './showPassage';

const ATTEMPTS = 20;
const ATTEMPT_DELAY_IN_MS = 100;

// The comments beside the section editor: the one being written, and the way from a comment to its words.
export const useSectionComments = ({
  manuscriptId,
  sections,
  selectedSectionId,
  editorRef,
  onSelectSection,
}: {
  manuscriptId: string;
  sections: SectionLike[];
  selectedSectionId?: string;
  editorRef: RefObject<HTMLDivElement | null>;
  onSelectSection: (sectionId: string) => void;
}) => {
  const comments = usePaperComments(manuscriptId);
  const [draft, setDraft] = useState<CommentDraft | null>(null);
  const openCount = comments.filter(
    ({ isResolved, parentCommentId }) =>
      isResolved !== true && typeof parentCommentId !== 'string',
  ).length;

  // They show by themselves where someone wrote something that is still open.
  const isOpenAtFirst = openCount > 0;
  const { isSheet, open, close } = useResearchSidePanel(COMMENTS_PANEL_ID, {
    isOpenAtFirst,
  });

  const startComment = (selection: EditorSelection | undefined) => {
    if (selectedSectionId === undefined) return;
    setDraft({ sectionId: selectedSectionId, selection });
    open();
  };

  const showThread = async ({ comment, sectionId }: CommentThread) => {
    const section = sections.find(({ id }) => id === sectionId);
    if (section === undefined) return;
    const source = section.content ?? '';
    if (section.id !== selectedSectionId) onSelectSection(section.id);
    const passage =
      comment.anchorObject === 'manuscriptSection'
        ? findPassage(source, comment)
        : undefined;
    if (passage === undefined) return;
    // It would cover the words it leads to.
    if (isSheet) {
      close();
      await new Promise((resolve) => setTimeout(resolve, ATTEMPT_DELAY_IN_MS));
    }
    // The editor of another section takes a moment to open.
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const editor =
        editorRef.current?.querySelector<HTMLElement>('.bn-editor');
      if (editor && selectPassage(editor, source, passage)) return;
      await new Promise((resolve) => setTimeout(resolve, ATTEMPT_DELAY_IN_MS));
    }
  };

  return {
    comments,
    openCount,
    isAvailable: isResearchHistoryAvailable(),
    isOpenAtFirst,
    // A draft belongs to the section it was started in.
    draft: draft?.sectionId === selectedSectionId ? draft : null,
    setDraft,
    startComment,
    showThread,
  };
};
