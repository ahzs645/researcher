import { styled } from '@linaria/react';
import {
  IconChevronDown,
  IconChevronRight,
  IconDotsVertical,
} from 'twenty-ui/display';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchMenu } from '@/local-db/research/components/interface/ResearchMenu';
import { type ManuscriptSectionOutlineNode } from '@/local-db/research/components/composer/manuscriptSectionOutlineTree';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import {
  type SectionLike,
  type SectionPlacement,
} from '@/local-db/research/manuscript/manuscriptTypes';

const PLACEMENTS: Array<{ value: SectionPlacement; label: string }> = [
  { value: 'FRONT_MATTER', label: 'Front matter' },
  { value: 'MAIN', label: 'Main text' },
  { value: 'BACK_MATTER', label: 'Back matter' },
  { value: 'SUPPLEMENT', label: 'Supplement' },
];

const StyledNode = styled.div<{ depth: number }>`
  margin-left: ${({ depth }) => (depth > 0 ? '12px' : '0')};
`;

const StyledRow = styled.div<{
  active: boolean;
}>`
  align-items: center;
  background: ${({ active }) =>
    active ? themeCssVariables.background.transparent.blue : 'transparent'};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: flex;
  position: relative;

  &:hover {
    background: ${({ active }) =>
      active
        ? themeCssVariables.background.transparent.blue
        : themeCssVariables.background.transparent.light};
  }
`;

const StyledChevron = styled.button`
  align-items: center;
  background: transparent;
  border: 0;
  color: ${themeCssVariables.font.color.tertiary};
  cursor: pointer;
  display: flex;
  flex: 0 0 24px;
  height: 24px;
  justify-content: center;
  padding: 0;
`;

const StyledChevronSpacer = styled.span`
  flex: 0 0 24px;
`;

const StyledSectionButton = styled.button`
  background: transparent;
  border: 0;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
  min-width: 0;
  padding: ${themeCssVariables.spacing[2]} 0;
  text-align: left;

  &[aria-current='true'] > span:first-of-type {
    font-weight: ${themeCssVariables.font.weight.semiBold};
  }
`;

const StyledTitle = styled.span`
  font-size: ${themeCssVariables.font.size.sm};
  font-weight: ${themeCssVariables.font.weight.medium};
  overflow-wrap: anywhere;
  width: 100%;
`;

const StyledMeta = styled.span`
  align-items: center;
  color: ${themeCssVariables.font.color.tertiary};
  display: flex;
  flex-wrap: wrap;
  font-size: ${themeCssVariables.font.size.xs};
  gap: ${themeCssVariables.spacing[1]};
`;

const StyledBadge = styled.span`
  background: ${themeCssVariables.background.transparent.light};
  border-radius: ${themeCssVariables.border.radius.pill};
  padding: 1px ${themeCssVariables.spacing[1]};
  white-space: nowrap;
`;

const StyledMove = styled.span`
  display: flex;
  margin-right: ${themeCssVariables.spacing[1]};
`;

// Left out where the title says it already.
const describeType = ({ name, sectionType }: SectionLike): string => {
  const type = (sectionType ?? 'OTHER').toLowerCase().replaceAll('_', ' ');
  return type === 'other' || (name ?? '').toLowerCase().includes(type)
    ? ''
    : ` · ${type}`;
};

type ManuscriptSectionOutlineRowProps = {
  node: ManuscriptSectionOutlineNode;
  depth: number;
  expandedSectionIds: Set<string>;
  selectedSectionId?: string;
  onChangePlacement: (sectionId: string, placement: SectionPlacement) => void;
  onSelectSection: (sectionId: string) => void;
  onReorderSection: (sourceId: string, targetId: string) => void;
  onToggleExpanded: (sectionId: string) => void;
};

export const ManuscriptSectionOutlineRow = ({
  node,
  depth,
  expandedSectionIds,
  selectedSectionId,
  onChangePlacement,
  onSelectSection,
  onReorderSection,
  onToggleExpanded,
}: ManuscriptSectionOutlineRowProps) => {
  const { section, children } = node;
  const { offPartIds } = usePaperData();
  const hasChildren = children.length > 0;
  const isExpanded = hasChildren && expandedSectionIds.has(section.id);

  return (
    <StyledNode depth={depth}>
      <StyledRow
        draggable
        active={section.id === selectedSectionId}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/manuscript-section-id', section.id);
        }}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('text/manuscript-section-id')) {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          const sourceId = event.dataTransfer.getData(
            'text/manuscript-section-id',
          );
          if (sourceId.length > 0) onReorderSection(sourceId, section.id);
        }}
      >
        {hasChildren ? (
          <StyledChevron
            type="button"
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${section.name ?? 'section'}`}
            aria-expanded={isExpanded}
            onClick={() => onToggleExpanded(section.id)}
          >
            {isExpanded ? (
              <IconChevronDown size={14} aria-hidden />
            ) : (
              <IconChevronRight size={14} aria-hidden />
            )}
          </StyledChevron>
        ) : (
          <StyledChevronSpacer />
        )}
        <StyledSectionButton
          type="button"
          aria-current={section.id === selectedSectionId ? 'true' : undefined}
          onClick={() => onSelectSection(section.id)}
        >
          <StyledTitle>{section.name ?? 'Untitled section'}</StyledTitle>
          <StyledMeta>
            <span>
              {section.wordCount ?? 0} words{describeType(section)}
            </span>
            {offPartIds.has(section.id) ? <StyledBadge>off</StyledBadge> : null}
            {section.includeInExport === false ? (
              <StyledBadge>not exported</StyledBadge>
            ) : null}
          </StyledMeta>
        </StyledSectionButton>
        <StyledMove>
          <ResearchMenu
            title="Move to another group"
            ariaLabel={`Move ${section.name ?? 'section'} to another group`}
            Icon={IconDotsVertical}
            isIconOnly
            level="text"
            items={PLACEMENTS.map(({ value, label }) => ({
              id: value,
              title: label,
              isSelected: value === (section.placement ?? 'MAIN'),
              onSelect: () => onChangePlacement(section.id, value),
            }))}
          />
        </StyledMove>
      </StyledRow>
      {isExpanded
        ? children.map((child) => (
            <ManuscriptSectionOutlineRow
              key={child.section.id}
              node={child}
              depth={depth + 1}
              expandedSectionIds={expandedSectionIds}
              selectedSectionId={selectedSectionId}
              onChangePlacement={onChangePlacement}
              onSelectSection={onSelectSection}
              onReorderSection={onReorderSection}
              onToggleExpanded={onToggleExpanded}
            />
          ))
        : null}
    </StyledNode>
  );
};
