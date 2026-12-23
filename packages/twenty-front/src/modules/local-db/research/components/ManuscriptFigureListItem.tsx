import { styled } from '@linaria/react';
import { useMemo } from 'react';
import { IconDotsVertical } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchMenu } from '@/local-db/research/components/interface/ResearchMenu';
import { useRefreshCount } from '@/local-db/research/components/composer/hooks/useHeldRecord';
import { ResearchStatus } from '@/local-db/research/components/interface/ResearchStatus';
import { ManuscriptFigureExpandedEditor } from '@/local-db/research/components/ManuscriptFigureExpandedEditor';
import { useManuscriptDiagramSvg } from '@/local-db/research/hooks/useManuscriptDiagramSvg';
import { type ManuscriptTableStyle } from '@/local-db/research/manuscript/manuscriptDocxTable';
import {
  type FigureStyle,
  parseFigureStyle,
} from '@/local-db/research/manuscript/manuscriptFigureStyle';
import {
  describeImageSource,
  resolveFigureImage,
} from '@/local-db/research/manuscript/manuscriptImages';
import {
  type JournalStyle,
  type NumberedFigure,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

type ManuscriptFigureListItemProps = {
  figure: NumberedFigure;
  sections: SectionLike[];
  // The first line of its caption, as printed.
  title: string;
  problems: string[];
  peerIndex: number;
  peerCount: number;
  isAdding: boolean;
  isExpanded: boolean;
  tableStyle: ManuscriptTableStyle;
  style: JournalStyle;
  onCopyReference: () => void;
  onCopyPlacement: () => void;
  onDelete: () => void;
  onToggle: () => void;
  onSelectSection: (sectionId: string) => void;
  onPersist: (values: Record<string, unknown>) => Promise<boolean>;
  onMove: (direction: -1 | 1) => void;
  onPlotTable: () => void;
  onReplaceImage: (file: File) => void;
  onChangeReferenceKey: (refKey: string) => Promise<boolean>;
  onFigureStyleChange: (figureStyle: FigureStyle | null) => void;
};

const StyledItem = styled.div`
  border-top: 1px solid ${themeCssVariables.border.color.light};
`;

const StyledRow = styled.div`
  align-items: center;
  display: flex;
  gap: ${themeCssVariables.spacing[3]};
  padding: ${themeCssVariables.spacing[3]} 0;

  @media (max-width: 700px) {
    align-items: stretch;
    flex-direction: column;
    gap: ${themeCssVariables.spacing[2]};
  }
`;

// The picture stands beside the title and what is said about it.
const StyledMain = styled.div`
  column-gap: ${themeCssVariables.spacing[3]};
  display: grid;
  flex: 1;
  grid-template-columns: 72px minmax(0, 1fr);
  min-width: 0;
`;

const StyledToggle = styled.button`
  align-self: end;
  background: none;
  border: 0;
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  min-height: 24px;
  padding: 0;
  text-align: left;

  &:hover {
    text-decoration: underline;
  }
`;

const StyledTitle = styled.span`
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  display: -webkit-box;
  font-size: ${themeCssVariables.font.size.md};
  line-height: 1.4;
  min-width: 0;
  overflow: hidden;
  overflow-wrap: anywhere;

  & > strong {
    font-weight: ${themeCssVariables.font.weight.semiBold};
  }
`;

const StyledMeta = styled.div`
  align-items: center;
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-wrap: wrap;
  font-size: ${themeCssVariables.font.size.sm};
  gap: 0 ${themeCssVariables.spacing[2]};
`;

const StyledActions = styled.div`
  align-items: center;
  display: flex;
  flex-shrink: 0;
  gap: ${themeCssVariables.spacing[1]};
`;

const StyledSectionLink = styled.button`
  background: transparent;
  border: 0;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  font: inherit;
  min-height: 24px;
  padding: 0;
  text-align: left;
  text-decoration: underline;
`;

// Every picture gets the same room, so numbers and titles line up. It opens the
// asset for a mouse; the keyboard has the title.
const StyledThumb = styled.span`
  align-items: center;
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  box-sizing: border-box;
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  font-size: ${themeCssVariables.font.size.sm};
  grid-row: span 2;
  height: 54px;
  justify-content: center;
  overflow: hidden;
  width: 72px;

  &[data-picture='true'] {
    /* Figures are drawn for white paper. */
    background: white;
  }

  & > img,
  & > svg {
    height: 100%;
    max-width: 100%;
    object-fit: contain;
    width: 100%;
  }
`;

const KIND_LABELS: Record<string, string> = {
  EQUATION: 'Equation',
  TABLE: 'Table',
  SCHEME: 'Scheme',
  BOX: 'Box',
  FIGURE: 'Figure',
};

export const ManuscriptFigureListItem = ({
  figure,
  sections,
  title,
  problems,
  peerIndex,
  peerCount,
  isAdding,
  isExpanded,
  tableStyle,
  style,
  onCopyReference,
  onCopyPlacement,
  onDelete,
  onToggle,
  onSelectSection,
  onPersist,
  onMove,
  onPlotTable,
  onReplaceImage,
  onChangeReferenceKey,
  onFigureStyleChange,
}: ManuscriptFigureListItemProps) => {
  const image = resolveFigureImage(figure);
  const refreshCount = useRefreshCount([figure.id]);
  const isDiagramFigure =
    typeof figure.diagramSource === 'string' &&
    figure.diagramSource.trim().length > 0;
  const figureStyle = useMemo(
    () => parseFigureStyle(style.figureStyle),
    [style.figureStyle],
  );
  const { svg: diagramSvg } = useManuscriptDiagramSvg(
    image.kind === 'none' ? figure.diagramSource : null,
    0,
    figureStyle,
  );
  const linkedSection = sections.find(({ id }) => id === figure.sectionId);
  const kind = figure.assetKind ?? 'FIGURE';
  const kindLabel = isDiagramFigure
    ? describeImageSource(figure)
    : kind === 'TABLE' || kind === 'EQUATION' || kind === 'BOX'
      ? KIND_LABELS[kind]
      : image.kind === 'none'
        ? (KIND_LABELS[kind] ?? 'Asset')
        : describeImageSource(figure);

  return (
    <StyledItem>
      <StyledRow>
        <StyledMain>
          {image.kind !== 'none' && kind !== 'TABLE' ? (
            <StyledThumb data-picture onClick={onToggle}>
              <img src={image.src} alt="" />
            </StyledThumb>
          ) : diagramSvg !== null ? (
            // Mermaid renders in strict mode, which sanitizes its own labels.
            <StyledThumb
              data-picture
              aria-hidden
              onClick={onToggle}
              dangerouslySetInnerHTML={{ __html: diagramSvg }}
            />
          ) : (
            <StyledThumb aria-hidden onClick={onToggle}>
              {isDiagramFigure ? 'Diagram' : (KIND_LABELS[kind] ?? 'Asset')}
            </StyledThumb>
          )}
          <StyledToggle
            type="button"
            aria-expanded={isExpanded}
            onClick={onToggle}
          >
            <StyledTitle>
              <strong>{figure.label}</strong>{' '}
              {title.length > 0 ? title : 'No caption'}
            </StyledTitle>
          </StyledToggle>
          <StyledMeta>
            <span>{kindLabel}</span>
            <span>#{figure.refKey ?? figure.id}</span>
            {linkedSection !== undefined ? (
              <StyledSectionLink
                type="button"
                onClick={() => onSelectSection(linkedSection.id)}
              >
                {linkedSection.name ?? 'Untitled section'}
              </StyledSectionLink>
            ) : (
              <span>End of document</span>
            )}
            {typeof figure.sourceLabel === 'string' &&
            figure.sourceLabel.trim().length > 0 &&
            figure.sourceLabel.trim() !== figure.number ? (
              <span>source: {figure.sourceLabel.trim()}</span>
            ) : null}
            {problems.length > 0 ? (
              <ResearchStatus kind="problem">
                {problems.join(' · ')}
              </ResearchStatus>
            ) : null}
          </StyledMeta>
        </StyledMain>
        <StyledActions>
          <Button
            title="Copy reference"
            ariaLabel={`Copy the reference to ${figure.label}`}
            variant="tertiary"
            size="small"
            onClick={onCopyReference}
          />
          <Button
            title={isExpanded ? 'Close' : 'Edit'}
            ariaLabel={`${isExpanded ? 'Close' : 'Edit'} ${figure.label}`}
            variant="tertiary"
            size="small"
            onClick={onToggle}
          />
          <ResearchMenu
            title="More actions"
            ariaLabel={`More actions for ${figure.label}`}
            Icon={IconDotsVertical}
            isIconOnly
            level="text"
            items={[
              {
                id: 'up',
                title: 'Move up',
                disabled: peerIndex <= 0,
                onSelect: () => onMove(-1),
              },
              {
                id: 'down',
                title: 'Move down',
                disabled: peerIndex < 0 || peerIndex === peerCount - 1,
                onSelect: () => onMove(1),
              },
              {
                id: 'placement',
                title: 'Copy placement linker',
                hint: 'Paste it into the text to print this there',
                startsGroup: true,
                onSelect: onCopyPlacement,
              },
              {
                id: 'delete',
                title: 'Delete',
                isDanger: true,
                onSelect: onDelete,
              },
            ]}
          />
        </StyledActions>
      </StyledRow>

      {isExpanded ? (
        <ManuscriptFigureExpandedEditor
          key={refreshCount}
          figure={figure}
          sections={sections}
          isAdding={isAdding}
          tableStyle={tableStyle}
          style={style}
          onPersist={onPersist}
          onPlotTable={onPlotTable}
          onReplaceImage={onReplaceImage}
          onChangeReferenceKey={onChangeReferenceKey}
          onFigureStyleChange={onFigureStyleChange}
        />
      ) : null}
    </StyledItem>
  );
};
