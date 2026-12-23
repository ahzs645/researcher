import { Button } from 'twenty-ui/input';

import { formatFileSize } from '@/file/utils/formatFileSize';
import { ResearchShowMore } from '@/local-db/research/components/interface/ResearchShowMore';
import {
  formatSavePointTime,
  savePointName,
} from '@/local-db/research/components/composer/history/manuscriptHistoryLabels';
import { useHeldRecord } from '@/local-db/research/components/composer/hooks/useHeldRecord';
import { useSavedInput } from '@/local-db/research/components/composer/hooks/useSavedInput';
import { type SavePoint } from '@/local-db/research/history/researchHistoryTypes';
import {
  parseSubmittedFiles,
  stageLabel,
  type SubmissionRound,
} from '@/local-db/research/revisions/submissionRounds';
import {
  StyledActions,
  StyledField,
  StyledFields,
  StyledHint,
  StyledInput,
  StyledRow,
  StyledRowCopy,
  StyledRowTitle,
  StyledSelect,
} from '@/local-db/research/submission/components/submissionCardStyles';
import { SUBMISSION_DECISION_OPTIONS } from '@/local-db/research/submission/submissionObjectSpecs';

type SubmissionRoundRowProps = {
  round: SubmissionRound;
  savePoint: SavePoint | undefined;
  onUpdate: (
    update: Partial<Omit<SubmissionRound, 'id'>>,
    source?: string,
  ) => Promise<boolean>;
  onDelete: () => void;
};

const dayOf = (value: string | null | undefined): string =>
  value?.slice(0, 10) ?? '';

// A day has no time zone; noon keeps it the same day in most of them.
const timeOfDay = (day: string): string | null =>
  day.length === 0 ? null : `${day}T12:00:00.000Z`;

export const SubmissionRoundRow = ({
  round,
  savePoint,
  onUpdate,
  onDelete,
}: SubmissionRoundRowProps) => {
  useHeldRecord('submissionRound', round);
  const number = useSavedInput({
    source: `round-number-${round.id}`,
    initialValue: round.manuscriptNumber ?? '',
    onSave: (manuscriptNumber) =>
      onUpdate({ manuscriptNumber }, `round-number-${round.id}`),
  });
  const notes = useSavedInput({
    source: `round-notes-${round.id}`,
    initialValue: round.notes ?? '',
    onSave: (value) => onUpdate({ notes: value }, `round-notes-${round.id}`),
  });
  const files = parseSubmittedFiles(round.files);
  const title = `${round.journalName?.trim() || 'Journal'}, ${stageLabel(round.stage).toLowerCase()}`;

  return (
    <StyledRow>
      <StyledRowCopy>
        <StyledRowTitle>{title}</StyledRowTitle>
        <StyledHint>
          {savePoint === undefined
            ? round.savePointId
              ? 'The version sent is not in the history of this browser.'
              : 'No version is linked to this submission.'
            : `Version sent: ${savePointName(savePoint)}, ${formatSavePointTime(savePoint.createdAt)}`}
        </StyledHint>
        <StyledFields>
          <StyledField>
            Sent on
            <StyledInput
              type="date"
              aria-label={`${title}: sent on`}
              value={dayOf(round.submittedAt)}
              onChange={(event) =>
                void onUpdate({ submittedAt: timeOfDay(event.target.value) })
              }
            />
          </StyledField>
          <StyledField>
            Decision
            <StyledSelect
              aria-label={`${title}: decision`}
              value={round.decision ?? 'PENDING'}
              onChange={(event) =>
                void onUpdate({
                  decision: event.target.value,
                  decidedAt:
                    event.target.value === 'PENDING'
                      ? null
                      : (round.decidedAt ?? new Date().toISOString()),
                })
              }
            >
              {SUBMISSION_DECISION_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </StyledSelect>
          </StyledField>
          <StyledField>
            Decided on
            <StyledInput
              type="date"
              aria-label={`${title}: decided on`}
              value={dayOf(round.decidedAt)}
              onChange={(event) =>
                void onUpdate({ decidedAt: timeOfDay(event.target.value) })
              }
            />
          </StyledField>
          <StyledField>
            Manuscript number
            <StyledInput
              aria-label={`${title}: manuscript number`}
              value={number.value}
              onChange={number.onChange}
              onBlur={number.onBlur}
            />
          </StyledField>
          <StyledField>
            Notes
            <StyledInput
              aria-label={`${title}: notes`}
              value={notes.value}
              onChange={notes.onChange}
              onBlur={notes.onBlur}
            />
          </StyledField>
        </StyledFields>
        {files.length === 0 ? null : (
          <ResearchShowMore
            id={`files-of-${round.id}`}
            what={`${files.length} ${files.length === 1 ? 'file' : 'files'} made for it`}
          >
            {files.map(({ name, bytes, sha256 }) => (
              <StyledHint key={name} title={`SHA-256 ${sha256}`}>
                {name}, {formatFileSize(bytes)}
              </StyledHint>
            ))}
          </ResearchShowMore>
        )}
      </StyledRowCopy>
      <StyledActions>
        <Button
          title="Remove"
          ariaLabel={`Remove ${title}`}
          variant="tertiary"
          size="small"
          onClick={onDelete}
        />
      </StyledActions>
    </StyledRow>
  );
};
