import { styled } from '@linaria/react';
import { useEffect, useRef, useState } from 'react';
import { IconMessage, IconPlus } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ManuscriptImportPanel } from '@/local-db/research/components/ManuscriptImportPanel';
import {
  COMMENTS_PANEL_ID,
  ManuscriptCommentsPanel,
} from '@/local-db/research/components/composer/comments/ManuscriptCommentsPanel';
import { useSectionComments } from '@/local-db/research/components/composer/comments/useSectionComments';
import { StyledResearchActionBar } from '@/local-db/research/components/interface/ResearchActionBar';
import { ResearchMenu } from '@/local-db/research/components/interface/ResearchMenu';
import { ResearchSidePanelButton } from '@/local-db/research/components/interface/ResearchSidePanelButton';
import { ManuscriptCommentProvider } from '@/local-db/research/components/editor/ManuscriptCommentContext';
import { ManuscriptDuplicateSectionReview } from '@/local-db/research/components/composer/ManuscriptDuplicateSectionReview';
import { ManuscriptSectionOutline } from '@/local-db/research/components/composer/ManuscriptSectionOutline';
import { ManuscriptWriteEditor } from '@/local-db/research/components/composer/ManuscriptWriteEditor';
import { type ManuscriptTableStyle } from '@/local-db/research/manuscript/manuscriptDocxTable';
import { manuscriptReferenceKey } from '@/local-db/research/components/editor/ManuscriptEditorContext';
import { extractCitationKeys } from '@/local-db/research/manuscript/manuscriptCrossReference';
import { type ScaffoldSectionDraft } from '@/local-db/research/manuscript/manuscriptScaffold';
import { findDuplicateSectionGroups } from '@/local-db/research/manuscript/manuscriptSectionDedupe';
import { type SubmissionRequirementTemplate } from '@/local-db/research/manuscript/manuscriptSubmissionRequirements';
import {
  type FigureLike,
  type JournalStyle,
  type ReferenceLike,
  type SectionLike,
  type SectionPlacement,
} from '@/local-db/research/manuscript/manuscriptTypes';

type ManuscriptWriteTabProps = {
  manuscriptId: string;
  manuscriptName?: string | null;
  sections: SectionLike[];
  figures: FigureLike[];
  references: ReferenceLike[];
  selectedSection?: SectionLike;
  style: JournalStyle;
  exportTableStyle: ManuscriptTableStyle;
  targetJournal?: SubmissionRequirementTemplate & { name?: string | null };
  submissionExtras?: string | null;
  competingInterests?: string | null;
  onEditFrontMatter: () => void;
  onDeleteSection: (sectionId: string) => Promise<void>;
  onDuplicateSection: (sectionId: string) => Promise<void>;
  onSelectSection: (sectionId: string) => void;
  onChangeSectionPlacement: (
    sectionId: string,
    placement: SectionPlacement,
  ) => void;
  onPersistSection: (markdown: string) => void;
  onPersistSectionError: () => void;
  onAddSection: (draft?: ScaffoldSectionDraft) => void;
  onScaffoldSections: () => void;
  onReorderSection: (sourceId: string, targetId: string) => void;
  missingScaffold: ScaffoldSectionDraft[];
  onSectionMetadataChanged: () => void;
  onImported: () => void;
  onDeleteDuplicateSections: (sectionIds: string[]) => Promise<void>;
};

const StyledTab = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
`;

const StyledWorkspace = styled.div`
  align-items: start;
  display: grid;
  gap: ${themeCssVariables.spacing[4]};
  grid-template-columns: minmax(200px, 240px) minmax(0, 1fr);

  /* An open side panel takes the room of the outline, not that of the text. */
  @media (max-width: 1280px) {
    [data-side-panel-layout]:has([data-side-panel-id]) & {
      grid-template-columns: minmax(0, 1fr);
    }

    [data-side-panel-layout]:has([data-side-panel-id]) & nav {
      max-height: 220px;
      position: static;
    }
  }

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const StyledOutlineColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
`;

export const ManuscriptWriteTab = ({
  manuscriptId,
  manuscriptName,
  sections,
  figures,
  references,
  selectedSection,
  style,
  exportTableStyle,
  targetJournal,
  submissionExtras,
  competingInterests,
  onEditFrontMatter,
  onDeleteSection,
  onDuplicateSection,
  onSelectSection,
  onChangeSectionPlacement,
  onPersistSection,
  onPersistSectionError,
  onAddSection,
  onScaffoldSections,
  onReorderSection,
  missingScaffold,
  onSectionMetadataChanged,
  onImported,
  onDeleteDuplicateSections,
}: ManuscriptWriteTabProps) => {
  const editorShellRef = useRef<HTMLDivElement>(null);
  const [minimumEditorHeight, setMinimumEditorHeight] = useState<
    number | undefined
  >();
  const duplicateSectionGroups = findDuplicateSectionGroups(sections);
  const firstWritingSectionId = sections.find(
    (section) => section.placement !== 'FRONT_MATTER',
  )?.id;
  const selectedWritingSection =
    selectedSection?.placement === 'FRONT_MATTER' ? undefined : selectedSection;
  const knownKeys = new Set(references.map(manuscriptReferenceKey));
  const citationKeys = [
    ...new Set(
      sections.flatMap(({ content }) =>
        extractCitationKeys(content ?? '', knownKeys),
      ),
    ),
  ];

  useEffect(() => {
    if (
      selectedSection?.placement === 'FRONT_MATTER' &&
      firstWritingSectionId !== undefined
    ) {
      onSelectSection(firstWritingSectionId);
    }
  }, [firstWritingSectionId, onSelectSection, selectedSection?.placement]);

  const selectSection = (sectionId: string) => {
    if (sectionId === selectedWritingSection?.id) return;
    const currentHeight =
      editorShellRef.current?.getBoundingClientRect().height;
    if (currentHeight !== undefined) setMinimumEditorHeight(currentHeight);
    onSelectSection(sectionId);
  };

  const comments = useSectionComments({
    manuscriptId,
    sections,
    selectedSectionId: selectedWritingSection?.id,
    editorRef: editorShellRef,
    onSelectSection: selectSection,
  });

  return (
    <StyledTab>
      <StyledResearchActionBar>
        <ResearchMenu
          title="Add section"
          level="main"
          align="left"
          Icon={IconPlus}
          items={[
            ...missingScaffold.map((draft) => ({
              id: `${draft.sectionType}-${draft.name}`,
              title: draft.name,
              onSelect: () => onAddSection(draft),
            })),
            {
              id: 'blank',
              title: 'Blank section',
              startsGroup: true,
              onSelect: () => onAddSection(undefined),
            },
          ]}
        />
        <ManuscriptImportPanel
          compact
          variant="secondary"
          manuscriptId={manuscriptId}
          manuscriptName={manuscriptName}
          existingSectionCount={sections.length}
          existingSections={sections}
          existingReferences={references}
          existingFigureRefKeys={figures
            .map(({ refKey }) => refKey)
            .filter(
              (refKey): refKey is string =>
                typeof refKey === 'string' && refKey.length > 0,
            )}
          exportTableStyle={exportTableStyle}
          targetJournal={targetJournal}
          submissionExtras={submissionExtras}
          competingInterests={competingInterests}
          onChanged={onImported}
        />
        {missingScaffold.length > 0 ? (
          <Button
            title={
              sections.length === 0
                ? 'Add the usual sections'
                : `Add missing sections (${missingScaffold.length})`
            }
            variant="secondary"
            size="medium"
            onClick={onScaffoldSections}
          />
        ) : null}
      </StyledResearchActionBar>

      <StyledWorkspace>
        <StyledOutlineColumn>
          <ManuscriptDuplicateSectionReview
            groups={duplicateSectionGroups}
            onDeleteSections={onDeleteDuplicateSections}
          />
          <ManuscriptSectionOutline
            sections={sections}
            selectedSectionId={selectedWritingSection?.id}
            onChangePlacement={onChangeSectionPlacement}
            onEditFrontMatter={onEditFrontMatter}
            onSelectSection={selectSection}
            onReorderSection={onReorderSection}
          />
        </StyledOutlineColumn>

        <ManuscriptCommentProvider
          value={comments.isAvailable ? comments.startComment : undefined}
        >
          <ManuscriptWriteEditor
            citationKeys={citationKeys}
            commentsButton={
              comments.isAvailable ? (
                <ResearchSidePanelButton
                  panelId={COMMENTS_PANEL_ID}
                  title={
                    comments.openCount > 0
                      ? `Comments (${comments.openCount})`
                      : 'Comments'
                  }
                  Icon={IconMessage}
                  isOpenAtFirst={comments.isOpenAtFirst}
                />
              ) : undefined
            }
            editorShellRef={editorShellRef}
            figures={figures}
            minimumEditorHeight={minimumEditorHeight}
            onEditorReady={() => setMinimumEditorHeight(undefined)}
            onDeleteSection={onDeleteSection}
            onDuplicateSection={onDuplicateSection}
            onPersistSection={onPersistSection}
            onPersistSectionError={onPersistSectionError}
            onSectionMetadataChanged={onSectionMetadataChanged}
            references={references}
            section={selectedWritingSection}
            sections={sections}
            style={style}
          />
        </ManuscriptCommentProvider>
      </StyledWorkspace>
      {comments.isAvailable ? (
        <ManuscriptCommentsPanel
          manuscriptId={manuscriptId}
          comments={comments.comments}
          sections={sections}
          figures={figures}
          selectedSectionId={selectedWritingSection?.id}
          draft={comments.draft}
          onDraftChange={comments.setDraft}
          onShow={(thread) => void comments.showThread(thread)}
          isOpenAtFirst={comments.isOpenAtFirst}
        />
      ) : null}
    </StyledTab>
  );
};
