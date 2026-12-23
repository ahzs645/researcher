import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import { formatFileSize } from '@/file/utils/formatFileSize';
import { ManuscriptSubmissionReadinessPanel } from '@/local-db/research/components/ManuscriptSubmissionReadinessPanel';
import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  type SubmissionCheckTarget,
  type SubmissionMaterials,
} from '@/local-db/research/manuscript/manuscriptSubmission';
import { useSubmissionRounds } from '@/local-db/research/revisions/hooks/useSubmissionRounds';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

import { useJournalPackage } from '@/local-db/research/submission/hooks/useJournalPackage';
import {
  type JournalPackageDefinition,
  type PackageStageId,
} from '@/local-db/research/submission/journalPackageDefinition';
import { type PackageManuscript } from '@/local-db/research/submission/packageDetails';
import {
  StyledActions,
  StyledCard,
  StyledCardTitle,
  StyledHint,
  StyledLink,
  StyledOption,
  StyledRow,
  StyledRowCopy,
  StyledRows,
} from './submissionCardStyles';

type JournalPackageCardProps = {
  bundle: ManuscriptBundle;
  manuscript: PackageManuscript;
  materials: SubmissionMaterials;
  definition: JournalPackageDefinition;
  isBlocked: boolean;
  onNavigateToFix?: (target: SubmissionCheckTarget, sectionId?: string) => void;
};

export const JournalPackageCard = ({
  bundle,
  manuscript,
  materials,
  definition,
  isBlocked,
  onNavigateToFix,
}: JournalPackageCardProps) => {
  const { stage, setStageId, readiness, isMaking, made, setMade, make } =
    useJournalPackage({ bundle, manuscript, materials, definition });
  const { addRound } = useSubmissionRounds(bundle.sourceInput.manuscript.id);
  const { enqueueErrorSnackBar, enqueueSuccessSnackBar } = useSnackBar();
  const [isRecording, setIsRecording] = useState(false);
  const journalName = bundle.style.name?.trim() || bundle.metadata.journal;

  const recordRound = async () => {
    if (made === null || isRecording) return;
    setIsRecording(true);
    try {
      await addRound({
        journalName: bundle.metadata.journal.trim() || journalName,
        stage: made.stageId,
        files: made.submittedFiles,
        ...(made.paperRecords === null
          ? {}
          : { paperRecords: made.paperRecords }),
      });
      setMade(null);
      enqueueSuccessSnackBar({
        message: 'Kept under Revisions, with a save point of this version',
      });
    } catch {
      enqueueErrorSnackBar({ message: 'Could not keep this submission' });
    } finally {
      setIsRecording(false);
    }
  };

  return (
    <StyledCard>
      <StyledCardTitle>
        Files for {journalName || 'the journal'}
      </StyledCardTitle>
      {definition.stages.map(({ id, label, description }) => (
        <StyledOption key={id}>
          <input
            type="radio"
            name="package-stage"
            value={id}
            checked={stage.id === id}
            disabled={isMaking}
            onChange={() => {
              setStageId(id as PackageStageId);
              setMade(null);
            }}
          />
          <span>
            {label}
            <StyledHint>{description}</StyledHint>
          </span>
        </StyledOption>
      ))}
      <ManuscriptSubmissionReadinessPanel
        title={`Checks for ${stage.label.toLowerCase()}`}
        readiness={readiness}
        onNavigate={onNavigateToFix}
      />
      <StyledActions>
        <Button
          title={isMaking ? 'Making the files…' : 'Make the files'}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={isMaking || isBlocked || !readiness.ready}
          onClick={() => void make()}
        />
        {definition.rulesUrl === undefined ? null : (
          <StyledLink
            href={definition.rulesUrl}
            target="_blank"
            rel="noreferrer"
          >
            The journal’s own rules
          </StyledLink>
        )}
      </StyledActions>
      {made === null ? null : (
        <>
          <StyledRows>
            {made.files.map(({ name, bytes }) => (
              <StyledRow key={name}>
                <StyledRowCopy>{name}</StyledRowCopy>
                <StyledHint>{formatFileSize(bytes.length)}</StyledHint>
              </StyledRow>
            ))}
          </StyledRows>
          <StyledActions>
            <Button
              title="I am sending these"
              variant="secondary"
              size="medium"
              disabled={isRecording}
              onClick={() => void recordRound()}
            />
            <StyledHint>
              Keeps this version, the date and the list of files under
              Revisions.
            </StyledHint>
          </StyledActions>
        </>
      )}
    </StyledCard>
  );
};
