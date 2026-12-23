import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import { formatFileSize } from '@/file/utils/formatFileSize';
import { describeHistoryError } from '@/local-db/research/history/researchHistoryErrors';
import { downloadExportFile } from '@/local-db/research/manuscript/manuscriptExport';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import {
  createMarkedPaper,
  type MarkedFile,
  type MarkedPaper,
} from '@/local-db/research/revisions/createMarkedPaper';
import {
  CURRENT_VERSION,
  type PaperVersions,
} from '@/local-db/research/revisions/hooks/usePaperVersions';
import {
  StyledActions,
  StyledCard,
  StyledCardTitle,
  StyledField,
  StyledFields,
  StyledHint,
  StyledInput,
  StyledRow,
  StyledRowCopy,
  StyledRows,
} from '@/local-db/research/submission/components/submissionCardStyles';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

import { VersionNumberNotes } from './VersionNumberNotes';
import { VersionSelect } from './VersionSelect';

type MarkedPaperCardProps = {
  style: JournalStyle;
  versions: PaperVersions;
  // The version that was sent last.
  initialVersionId: string;
  // Absent while there is no submission to add them to.
  onKeepFiles?: (files: MarkedFile[]) => Promise<void>;
};

export const MarkedPaperCard = ({
  style,
  versions: { savePoints, loadVersion },
  initialVersionId,
  onKeepFiles,
}: MarkedPaperCardProps) => {
  const { enqueueErrorSnackBar, enqueueSuccessSnackBar } = useSnackBar();
  const [chosenVersionId, setChosenVersionId] = useState<string | null>(null);
  const [afterId, setAfterId] = useState(CURRENT_VERSION);
  const [author, setAuthor] = useState('Authors');
  const [isMaking, setIsMaking] = useState(false);
  const [made, setMade] = useState<MarkedPaper | null>(null);
  const beforeId = chosenVersionId ?? initialVersionId;

  const make = async () => {
    if (isMaking || beforeId.length === 0) return;
    setIsMaking(true);
    setMade(null);
    try {
      setMade(
        await createMarkedPaper({
          before: await loadVersion(beforeId),
          after: await loadVersion(afterId),
          style,
          stamp: {
            author: author.trim() || 'Authors',
            date: `${new Date().toISOString().slice(0, 19)}Z`,
          },
        }),
      );
    } catch (error) {
      enqueueErrorSnackBar({
        message: `The marked-up paper could not be made. ${describeHistoryError(error)}`,
      });
    } finally {
      setIsMaking(false);
    }
  };
  const keep = async () => {
    if (made === null || onKeepFiles === undefined) return;
    try {
      await onKeepFiles(made.files);
      enqueueSuccessSnackBar({ message: 'Added to the last submission' });
    } catch {
      enqueueErrorSnackBar({ message: 'Could not add them' });
    }
  };

  return (
    <StyledCard>
      <StyledCardTitle>Marked-up paper</StyledCardTitle>
      <StyledHint>
        Shows reviewers what changed between two versions: new text underlined
        in blue, old text struck through in red. The Word file has real tracked
        changes, which can be accepted or rejected.
      </StyledHint>
      <StyledFields>
        <VersionSelect
          label="Changes since"
          value={beforeId}
          savePoints={savePoints}
          offersCurrent={false}
          onChange={setChosenVersionId}
        />
        <VersionSelect
          label="Up to"
          value={afterId}
          savePoints={savePoints}
          offersCurrent
          onChange={setAfterId}
        />
        <StyledField>
          Name beside the changes in Word
          <StyledInput
            value={author}
            onChange={(event) => setAuthor(event.target.value)}
          />
        </StyledField>
      </StyledFields>
      <StyledActions>
        <Button
          title={isMaking ? 'Comparing…' : 'Make the marked-up files'}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={isMaking || beforeId.length === 0}
          onClick={() => void make()}
        />
      </StyledActions>
      {made === null ? null : (
        <>
          <StyledHint role="status">
            {made.changes.length === 0
              ? 'Nothing that is printed differs between these versions.'
              : `${made.changes.length} ${made.changes.length === 1 ? 'passage' : 'passages'} changed.`}
          </StyledHint>
          <VersionNumberNotes notes={made.numberNotes} />
          <StyledRows>
            {made.files.map(({ name, bytes }) => (
              <StyledRow key={name}>
                <StyledRowCopy>
                  {name}
                  <StyledHint>{formatFileSize(bytes.length)}</StyledHint>
                </StyledRowCopy>
                <Button
                  title="Download"
                  ariaLabel={`Download ${name}`}
                  variant="secondary"
                  size="medium"
                  onClick={() =>
                    downloadExportFile({
                      filename: name,
                      mimeType: 'application/octet-stream',
                      content: new Blob([new Uint8Array(bytes).buffer]),
                    })
                  }
                />
              </StyledRow>
            ))}
          </StyledRows>
          {onKeepFiles === undefined ? null : (
            <StyledActions>
              <Button
                title="Note them with the last submission"
                variant="tertiary"
                size="small"
                onClick={() => void keep()}
              />
            </StyledActions>
          )}
          <StyledHint>
            Text that moved shows as removed in one place and new in another.
            Both versions are printed in the journal’s present form, so a change
            of journal or layout does not show.
          </StyledHint>
          {made.notes.length === 0 ? null : (
            <div>
              Changed, but not visible in the files:
              <ul>
                {made.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </StyledCard>
  );
};
