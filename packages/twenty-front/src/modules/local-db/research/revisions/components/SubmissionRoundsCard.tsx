import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import { useRefreshCount } from '@/local-db/research/components/composer/hooks/useHeldRecord';
import { type PaperVersions } from '@/local-db/research/revisions/hooks/usePaperVersions';
import { type useSubmissionRounds } from '@/local-db/research/revisions/hooks/useSubmissionRounds';
import {
  StyledActions,
  StyledCard,
  StyledCardTitle,
  StyledField,
  StyledFields,
  StyledHint,
  StyledInput,
  StyledRows,
  StyledSelect,
} from '@/local-db/research/submission/components/submissionCardStyles';
import { SUBMISSION_STAGE_OPTIONS } from '@/local-db/research/submission/submissionObjectSpecs';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

import { SubmissionRoundRow } from './SubmissionRoundRow';
import { VersionSelect } from './VersionSelect';

type SubmissionRoundsCardProps = {
  journalName: string;
  rounds: ReturnType<typeof useSubmissionRounds>;
  versions: PaperVersions;
};

export const SubmissionRoundsCard = ({
  journalName,
  rounds: { rounds, isLoading, addRound, updateRound, deleteRound },
  versions,
}: SubmissionRoundsCardProps) => {
  const { enqueueErrorSnackBar } = useSnackBar();
  const [isAdding, setIsAdding] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [journal, setJournal] = useState(journalName);
  const [stage, setStage] = useState('FIRST_SUBMISSION');
  const [versionId, setVersionId] = useState('NOW');
  const refreshCount = useRefreshCount(rounds.map(({ id }) => id));

  const attempt = async (
    save: () => Promise<unknown>,
    message: string,
  ): Promise<boolean> => {
    try {
      await save();
      return true;
    } catch {
      enqueueErrorSnackBar({ message });
      return false;
    }
  };
  const add = async () => {
    if (isSaving) return;
    setIsSaving(true);
    const isAdded = await attempt(
      async () =>
        addRound({
          journalName: journal.trim(),
          stage,
          files: [],
          ...(versionId === 'NOW' ? {} : { savePointId: versionId }),
        }),
      'Could not add the submission',
    );
    if (isAdded) {
      await versions.reload();
      setIsAdding(false);
    }
    setIsSaving(false);
  };

  return (
    <StyledCard>
      <StyledCardTitle>Submissions</StyledCardTitle>
      <StyledHint>
        Each time the paper was sent, with the version that went out. They stay
        when the paper moves to another journal or goes back to an older
        version.
      </StyledHint>
      {rounds.length === 0 && !isLoading ? (
        <StyledHint>
          Nothing was sent yet. “I am sending these” under Export adds a
          submission, or add one here that you sent before.
        </StyledHint>
      ) : null}
      <StyledRows>
        {rounds.map((round) => (
          <SubmissionRoundRow
            key={`${round.id}-${refreshCount}`}
            round={round}
            savePoint={versions.savePoints.find(
              ({ id }) => id === round.savePointId,
            )}
            onUpdate={(update, source) =>
              attempt(
                () => updateRound(round.id, update, source),
                'Could not save this submission',
              )
            }
            onDelete={() =>
              void attempt(
                () => deleteRound(round.id),
                'Could not remove this submission',
              )
            }
          />
        ))}
      </StyledRows>
      {isAdding ? (
        <>
          <StyledFields>
            <StyledField>
              Journal
              <StyledInput
                aria-label="Journal of the submission"
                value={journal}
                onChange={(event) => setJournal(event.target.value)}
              />
            </StyledField>
            <StyledField>
              Stage
              <StyledSelect
                aria-label="Stage of the submission"
                value={stage}
                onChange={(event) => setStage(event.target.value)}
              >
                {SUBMISSION_STAGE_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </StyledSelect>
            </StyledField>
            <VersionSelect
              label="Version that was sent"
              value={versionId}
              savePoints={versions.savePoints}
              offersCurrent
              onChange={setVersionId}
            />
          </StyledFields>
          <StyledActions>
            <Button
              title="Add submission"
              variant="primary"
              accent="blue"
              size="medium"
              disabled={isSaving || journal.trim().length === 0}
              onClick={() => void add()}
            />
            <Button
              title="Cancel"
              variant="tertiary"
              size="small"
              onClick={() => setIsAdding(false)}
            />
          </StyledActions>
        </>
      ) : (
        <StyledActions>
          <Button
            title="Add a submission"
            variant="secondary"
            size="medium"
            onClick={() => setIsAdding(true)}
          />
        </StyledActions>
      )}
    </StyledCard>
  );
};
