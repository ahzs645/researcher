import { styled } from '@linaria/react';
import { useEffect, useRef, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { MOBILE_VIEWPORT, themeCssVariables } from 'twenty-ui/theme-constants';

import {
  type SaveConflict,
  type SaveConflictChoice,
} from '@/local-db/data-source/saveConflicts';
import {
  compareConflictTexts,
  conflictFieldLabel,
  conflictRecordLabel,
  conflictValueText,
} from '@/local-db/data-source/saveConflictText';
import { canKeepBothVersions } from '@/local-db/data-source/keepOtherSectionVersion';
import { RootStackingContextZIndices } from '@/ui/layout/constants/RootStackingContextZIndices';

export type SaveConflictAnswer = SaveConflictChoice | 'BOTH';

type SaveConflictDialogProps = {
  conflict: SaveConflict;
  onAnswer: (answer: SaveConflictAnswer) => void;
};

const StyledOverlay = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.overlayPrimary};
  display: flex;
  inset: 0;
  justify-content: center;
  padding: ${themeCssVariables.spacing[4]};
  position: fixed;
  z-index: ${RootStackingContextZIndices.Dialog};
`;

const StyledCard = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  box-shadow: ${themeCssVariables.boxShadow.strong};
  box-sizing: border-box;
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.md};
  gap: ${themeCssVariables.spacing[4]};
  max-height: 100%;
  max-width: 960px;
  overflow-y: auto;
  padding: ${themeCssVariables.spacing[6]};
  width: 100%;
`;

const StyledTitle = styled.h1`
  font-size: ${themeCssVariables.font.size.lg};
  font-weight: ${themeCssVariables.font.weight.semiBold};
  margin: 0;
  outline: none;
`;

const StyledText = styled.p`
  color: ${themeCssVariables.font.color.secondary};
  line-height: 1.5;
  margin: 0;
`;

const StyledVersions = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  grid-template-columns: repeat(2, minmax(0, 1fr));

  @media (max-width: ${MOBILE_VIEWPORT}px) {
    grid-template-columns: 1fr;
  }
`;

const StyledVersion = styled.section`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
`;

const StyledVersionHeader = styled.div`
  align-items: center;
  display: flex;
  font-weight: ${themeCssVariables.font.weight.medium};
  gap: ${themeCssVariables.spacing[2]};
  justify-content: space-between;
`;

const StyledVersionText = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  font-size: ${themeCssVariables.font.size.sm};
  line-height: 1.5;
  max-height: 36vh;
  min-height: 48px;
  overflow: auto;
  overflow-wrap: anywhere;
  padding: ${themeCssVariables.spacing[3]};
  white-space: pre-wrap;
`;

const StyledDifferent = styled.mark`
  background: ${themeCssVariables.background.transparent.blue};
  color: inherit;
`;

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: flex-end;
`;

type VersionProps = {
  title: string;
  text: string;
  otherText: string;
};

const Version = ({ title, text, otherText }: VersionProps) => {
  const [copyTitle, setCopyTitle] = useState('Copy');

  return (
    <StyledVersion>
      <StyledVersionHeader>
        {title}
        <Button
          title={copyTitle}
          variant="tertiary"
          size="small"
          onClick={() =>
            void navigator.clipboard
              .writeText(text)
              .then(() => setCopyTitle('Copied'))
              .catch(() => setCopyTitle('Select the text to copy it'))
          }
        />
      </StyledVersionHeader>
      <StyledVersionText tabIndex={0} aria-label={title}>
        {text.length === 0
          ? '(empty)'
          : compareConflictTexts(text, otherText).map((line, index) => (
              <span key={index}>
                {line.isDifferent ? (
                  <StyledDifferent>{line.text}</StyledDifferent>
                ) : (
                  line.text
                )}
                {'\n'}
              </span>
            ))}
      </StyledVersionText>
    </StyledVersion>
  );
};

// The save waits behind this dialog, so it has no close button and does not
// go away on Escape or a click beside it: either would have to pick a version.
export const SaveConflictDialog = ({
  conflict,
  onAnswer,
}: SaveConflictDialogProps) => {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const isDeleted = conflict.kind === 'DELETED';
  const label = conflictRecordLabel(conflict);

  useEffect(() => {
    titleRef.current?.focus();
  }, [conflict]);

  return (
    <StyledOverlay onKeyDown={(event) => event.stopPropagation()}>
      <StyledCard
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-conflict-title"
      >
        <StyledTitle id="save-conflict-title" ref={titleRef} tabIndex={-1}>
          {isDeleted ? 'Deleted in another tab' : 'Changed in another tab'}
        </StyledTitle>
        <StyledText>
          {isDeleted
            ? `You changed ${label} here, but it was deleted in another tab. Nothing has been saved over it yet.`
            : `You changed ${label} here, and it was also changed in another tab. Nothing has been overwritten yet. Lines that differ are marked.`}
        </StyledText>
        {conflict.fields.map(({ name, mine, theirs }) => {
          const mineText = conflictValueText(mine);
          const theirsText = conflictValueText(theirs);
          return (
            <div key={name}>
              <StyledText>{conflictFieldLabel(name)}</StyledText>
              <StyledVersions>
                <Version
                  title="This tab"
                  text={mineText}
                  otherText={theirsText}
                />
                <Version
                  title={isDeleted ? 'Before it was deleted' : 'The other tab'}
                  text={theirsText}
                  otherText={mineText}
                />
              </StyledVersions>
            </div>
          );
        })}
        <StyledActions>
          <Button
            title={isDeleted ? 'Leave it deleted' : 'Use the other tab’s'}
            variant="secondary"
            onClick={() => onAnswer('THEIRS')}
          />
          <Button
            title={isDeleted ? 'Bring it back with my text' : 'Keep mine'}
            variant="secondary"
            onClick={() => onAnswer('MINE')}
          />
          {canKeepBothVersions(conflict) ? (
            <Button
              title="Keep both"
              variant="primary"
              accent="blue"
              onClick={() => onAnswer('BOTH')}
            />
          ) : null}
        </StyledActions>
      </StyledCard>
    </StyledOverlay>
  );
};
