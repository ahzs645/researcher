import { styled } from '@linaria/react';
import { useState } from 'react';
import { IconPlus } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchSidePanel } from '@/local-db/research/components/interface/ResearchSidePanel';
import { type EditorSelection } from '@/local-db/research/components/editor/readEditorSelection';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import {
  type FigureLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { type CommentRecord } from '@/local-db/research/word-review/comments/commentFields';

import { ManuscriptCommentCard } from './ManuscriptCommentCard';
import { ManuscriptCommentForm } from './ManuscriptCommentForm';
import {
  buildCommentThreads,
  type CommentThread,
  readableQuote,
} from './paperCommentThreads';
import { useCommentActions } from './useCommentActions';

export const COMMENTS_PANEL_ID = 'comments';

export type CommentDraft = { sectionId: string; selection?: EditorSelection };

type ManuscriptCommentsPanelProps = {
  manuscriptId: string;
  comments: CommentRecord[];
  sections: SectionLike[];
  figures: FigureLike[];
  selectedSectionId?: string;
  draft: CommentDraft | null;
  onDraftChange: (draft: CommentDraft | null) => void;
  onShow: (thread: CommentThread) => void;
  isOpenAtFirst: boolean;
};

const StyledOptions = styled.div`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-wrap: wrap;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[4]};

  & label {
    align-items: center;
    display: flex;
    gap: ${themeCssVariables.spacing[1]};
  }
`;

const StyledEmpty = styled.p`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.sm};
  line-height: 1.5;
  margin: 0;
`;

export const ManuscriptCommentsPanel = ({
  manuscriptId,
  comments,
  sections,
  figures,
  selectedSectionId,
  draft,
  onDraftChange,
  onShow,
  isOpenAtFirst,
}: ManuscriptCommentsPanelProps) => {
  const [showsPaper, setShowsPaper] = useState(false);
  const [showsResolved, setShowsResolved] = useState(false);
  const { text } = usePaperData();
  const { add, remove, resolve } = useCommentActions(manuscriptId);
  const threads = buildCommentThreads(comments, sections, figures);
  const inView = threads.filter(
    ({ sectionId }) => showsPaper || sectionId === selectedSectionId,
  );
  const resolvedCount = inView.filter(
    ({ comment }) => comment.isResolved === true,
  ).length;
  const shown = inView.filter(
    ({ comment }) => showsResolved || comment.isResolved !== true,
  );
  const elsewhere = threads.length - inView.length;
  const quote = readableQuote(
    draft?.selection?.text.slice(
      draft.selection.passage.start,
      draft.selection.passage.end,
    ),
    text.states,
  );

  const addToSection = (body: string, authorName: string) => {
    if (draft === null) return Promise.resolve(false);
    const text =
      draft.selection?.text ??
      sections.find(({ id }) => id === draft.sectionId)?.content ??
      '';
    return add({
      body,
      authorName,
      place: {
        field: {
          objectName: 'manuscriptSection',
          recordId: draft.sectionId,
          field: 'content',
        },
        text,
        passage: draft.selection?.passage ?? { start: 0, end: 0 },
      },
    });
  };

  return (
    <ResearchSidePanel
      panelId={COMMENTS_PANEL_ID}
      title="Comments"
      isOpenAtFirst={isOpenAtFirst}
    >
      <StyledOptions>
        <label>
          <input
            type="checkbox"
            checked={showsPaper}
            onChange={(event) => setShowsPaper(event.target.checked)}
          />
          Whole paper
        </label>
        {resolvedCount > 0 ? (
          <label>
            <input
              type="checkbox"
              checked={showsResolved}
              onChange={(event) => setShowsResolved(event.target.checked)}
            />
            Resolved ({resolvedCount})
          </label>
        ) : null}
      </StyledOptions>
      {draft !== null ? (
        <ManuscriptCommentForm
          key={`${draft.sectionId}-${quote}`}
          label={
            quote.length > 0
              ? `Your comment on “${quote}”`
              : 'Your comment on this section'
          }
          submitLabel="Comment"
          onCancel={() => onDraftChange(null)}
          onSubmit={async (body, authorName) => {
            const isSaved = await addToSection(body, authorName);
            if (isSaved) onDraftChange(null);
            return isSaved;
          }}
        />
      ) : selectedSectionId !== undefined ? (
        <Button
          title="Comment on this section"
          Icon={IconPlus}
          variant="secondary"
          size="medium"
          onClick={() => onDraftChange({ sectionId: selectedSectionId })}
        />
      ) : null}
      {shown.map((thread) => (
        <ManuscriptCommentCard
          key={thread.comment.id}
          thread={thread}
          showsPlace={showsPaper || thread.comment.anchorObject === 'figure'}
          onShow={() => onShow(thread)}
          onReply={(body, authorName) =>
            add({ body, authorName, parentCommentId: thread.comment.id })
          }
          onResolve={(isResolved) => void resolve(thread.comment, isResolved)}
          onDelete={(comment) => void remove(comment)}
        />
      ))}
      {shown.length === 0 && draft === null ? (
        <StyledEmpty>
          No open comments here. Select words in the text to comment on them.
          Comments are never printed.
        </StyledEmpty>
      ) : null}
      {!showsPaper && elsewhere > 0 ? (
        <StyledEmpty>{elsewhere} more in other parts of the paper.</StyledEmpty>
      ) : null}
    </ResearchSidePanel>
  );
};
