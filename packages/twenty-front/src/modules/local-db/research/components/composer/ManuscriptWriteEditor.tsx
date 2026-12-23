import { styled } from '@linaria/react';
import { isDefined } from 'twenty-shared/utils';
import { IconAdjustments } from 'twenty-ui/display';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { type ReactNode, type Ref } from 'react';

import { ResearchEmptyState } from '@/local-db/research/components/interface/ResearchEmptyState';
import { ResearchSidePanel } from '@/local-db/research/components/interface/ResearchSidePanel';
import { ResearchSidePanelButton } from '@/local-db/research/components/interface/ResearchSidePanelButton';
import { useRefreshCount } from '@/local-db/research/components/composer/hooks/useHeldRecord';
import { ManuscriptSectionActionsMenu } from '@/local-db/research/components/ManuscriptSectionActionsMenu';
import { ManuscriptSectionEditor } from '@/local-db/research/components/ManuscriptSectionEditor';
import { ManuscriptSectionMetadataPanel } from '@/local-db/research/components/ManuscriptSectionMetadataPanel';
import { wordLimitStatus } from '@/local-db/research/manuscript/manuscriptScaffold';
import {
  type FigureLike,
  type JournalStyle,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

const SECTION_DETAILS_PANEL_ID = 'section-details';

type ManuscriptWriteEditorProps = {
  citationKeys: string[];
  commentsButton?: ReactNode;
  editorShellRef: Ref<HTMLDivElement>;
  figures: FigureLike[];
  minimumEditorHeight?: number;
  onEditorReady: () => void;
  onDeleteSection: (sectionId: string) => Promise<void>;
  onDuplicateSection: (sectionId: string) => Promise<void>;
  onPersistSection: (markdown: string) => void | Promise<void>;
  onPersistSectionError: () => void;
  onSectionMetadataChanged: () => void;
  references: ReferenceLike[];
  section?: SectionLike;
  sections: SectionLike[];
  style: JournalStyle;
};

const StyledEditorColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
  min-width: 0;
`;

const StyledHead = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[4]};
  justify-content: space-between;

  & > h2 {
    color: ${themeCssVariables.font.color.primary};
    flex: 1 1 200px;
    font-size: ${themeCssVariables.font.size.lg};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }
`;

const StyledTools = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledLimit = styled.span<{ over: boolean }>`
  color: ${({ over }) =>
    over
      ? themeCssVariables.font.color.danger
      : themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
  font-weight: ${({ over }) =>
    over ? themeCssVariables.font.weight.medium : 'normal'};
`;

export const ManuscriptWriteEditor = ({
  citationKeys,
  commentsButton,
  editorShellRef,
  figures,
  minimumEditorHeight,
  onEditorReady,
  onDeleteSection,
  onDuplicateSection,
  onPersistSection,
  onPersistSectionError,
  onSectionMetadataChanged,
  references,
  section,
  sections,
  style,
}: ManuscriptWriteEditorProps) => {
  const refreshCount = useRefreshCount(isDefined(section) ? [section.id] : []);
  const wordStatus = isDefined(section)
    ? wordLimitStatus(section.wordCount, section.wordLimit)
    : undefined;

  return (
    <StyledEditorColumn>
      {isDefined(section) ? (
        <>
          <StyledHead>
            <h2>{section.name ?? 'Untitled section'}</h2>
            <StyledTools>
              {commentsButton}
              <ResearchSidePanelButton
                panelId={SECTION_DETAILS_PANEL_ID}
                title="Section details"
                Icon={IconAdjustments}
              />
              <ManuscriptSectionActionsMenu
                section={section}
                sections={sections}
                figures={figures}
                onChanged={onSectionMetadataChanged}
                onDelete={() => onDeleteSection(section.id)}
                onDuplicate={() => onDuplicateSection(section.id)}
              />
            </StyledTools>
          </StyledHead>
          <ResearchSidePanel
            panelId={SECTION_DETAILS_PANEL_ID}
            title="Section details"
            subject={section.name ?? 'Untitled section'}
          >
            <ManuscriptSectionMetadataPanel
              key={`section-metadata-${section.id}-${refreshCount}`}
              section={section}
              sections={sections}
              figures={figures}
              onChanged={onSectionMetadataChanged}
            />
          </ResearchSidePanel>
          <ManuscriptSectionEditor
            key={section.id}
            citationKeys={citationKeys}
            containerRef={editorShellRef}
            figures={figures}
            initialMarkdown={section.content ?? ''}
            minimumHeight={minimumEditorHeight}
            onPersist={onPersistSection}
            onPersistError={onPersistSectionError}
            onReady={onEditorReady}
            references={references}
            sectionId={section.id}
            sections={sections}
            style={style}
          />
          {isDefined(wordStatus) ? (
            <StyledLimit over={wordStatus.over}>
              {wordStatus.wordLimit === null
                ? `${wordStatus.wordCount} words`
                : wordStatus.over
                  ? `${wordStatus.wordCount} / ${wordStatus.wordLimit} words · ${Math.abs(wordStatus.remaining ?? 0)} over limit`
                  : `${wordStatus.wordCount} / ${wordStatus.wordLimit} words · ${wordStatus.remaining} left`}
            </StyledLimit>
          ) : null}
        </>
      ) : (
        <ResearchEmptyState
          title={
            sections.length === 0 ? 'No sections yet' : 'No section is open'
          }
        >
          {sections.length === 0
            ? 'Import a document you already have, add the usual sections, or add them one by one.'
            : 'Choose one in the list, or add one, to start writing.'}
        </ResearchEmptyState>
      )}
    </StyledEditorColumn>
  );
};
