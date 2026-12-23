import { styled } from '@linaria/react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { PaperZipMatchList } from '@/local-db/research/import-wizard/components/PaperZipMatchList';
import { usePaperZipImport } from '@/local-db/research/import-wizard/hooks/usePaperZipImport';
import { describeKeptChartPicture } from '@/local-db/research/manuscript/manuscriptChartPreview';
import { getWorkspaceStores } from '@/local-db/research/workspace-archive/workspaceBackup';
import { ImportReview } from '@/local-db/research/workspace-backup/components/ImportReview';

type PaperZipImportStepProps = {
  file: File;
  openManuscriptId: string;
  isNewManuscript: boolean;
  registerCommitState: (isCommitting: boolean) => void;
  onAddParts: () => void;
  onBack: () => void;
};

const StyledContainer = styled.div`
  box-sizing: border-box;
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex: 1;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[4]};
  min-width: 0;
  overflow-y: auto;
  padding: ${themeCssVariables.spacing[6]};

  @media (max-width: 600px) {
    padding: ${themeCssVariables.spacing[4]};
  }
`;

const StyledTargets = styled.fieldset`
  border: 0;
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  margin: 0;
  min-width: 0;
  padding: 0;

  & legend {
    font-size: ${themeCssVariables.font.size.md};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin-bottom: ${themeCssVariables.spacing[2]};
    overflow-wrap: anywhere;
    padding: 0;
  }

  & label {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
  }

  & select {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    color: ${themeCssVariables.font.color.primary};
    font: inherit;
    height: 28px;
    max-width: 100%;
    min-width: 0;
  }
`;

const StyledActions = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledNotice = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.color.orange};
  border-radius: ${themeCssVariables.border.radius.sm};
  overflow-wrap: anywhere;
  padding: ${themeCssVariables.spacing[3]};
`;

const StyledError = styled.div`
  color: ${themeCssVariables.font.color.danger};
`;

// A ZIP of a paper can be a newer version of one that is already here.
export const PaperZipImportStep = ({
  file,
  openManuscriptId,
  isNewManuscript,
  registerCommitState,
  onAddParts,
  onBack,
}: PaperZipImportStepProps) => {
  const {
    zip,
    papers,
    target,
    chooseTarget,
    matching,
    changeMatch,
    review,
    isImporting,
    error,
    runImport,
  } = usePaperZipImport({
    file,
    openManuscriptId,
    isNewManuscript,
    registerCommitState,
  });
  const hasOneAnswer = isNewManuscript && papers.length === 0;
  const updatedPaperId =
    target?.kind === 'UPDATE'
      ? target.manuscriptId
      : isNewManuscript
        ? papers[0]?.id
        : openManuscriptId;

  return (
    <StyledContainer>
      {zip !== null && target !== null && !hasOneAnswer ? (
        <StyledTargets disabled={isImporting}>
          <legend>What is “{zip.manifest.metadata.title}”?</legend>
          {updatedPaperId !== undefined ? (
            <label>
              <input
                type="radio"
                name="paper-zip-target"
                checked={target.kind === 'UPDATE'}
                onChange={() =>
                  chooseTarget({
                    kind: 'UPDATE',
                    manuscriptId: updatedPaperId,
                  })
                }
              />
              A newer version of
              <select
                aria-label="Paper to update"
                value={updatedPaperId}
                onChange={(event) =>
                  chooseTarget({
                    kind: 'UPDATE',
                    manuscriptId: event.target.value,
                  })
                }
              >
                {papers.map(({ id, title }) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label>
            <input
              type="radio"
              name="paper-zip-target"
              checked={target.kind === 'NEW'}
              onChange={() => chooseTarget({ kind: 'NEW' })}
            />
            A new paper
          </label>
          {!isNewManuscript ? (
            <label>
              <input
                type="radio"
                name="paper-zip-target"
                checked={target.kind === 'PARTS'}
                onChange={() => chooseTarget({ kind: 'PARTS' })}
              />
              More sections, figures and references for the open paper
            </label>
          ) : null}
        </StyledTargets>
      ) : zip !== null ? (
        <div>“{zip.manifest.metadata.title}”</div>
      ) : error === null ? (
        <div role="status">Reading the ZIP…</div>
      ) : null}

      {(zip?.keptPictures ?? []).map((keptPicture) => (
        <StyledNotice key={keptPicture.figureName} role="status">
          {describeKeptChartPicture(keptPicture)}
        </StyledNotice>
      ))}

      {zip !== null && matching !== null ? (
        <PaperZipMatchList
          manifest={zip.manifest}
          matches={matching.matches}
          local={matching.local}
          isDisabled={isImporting}
          onChange={changeMatch}
        />
      ) : null}

      {review !== null && target?.kind !== 'PARTS' ? (
        <ImportReview
          stores={getWorkspaceStores()}
          review={review}
          isImporting={isImporting}
          error={error}
          savePointCount={zip?.history.savePoints.length ?? 0}
          importLabel={
            target?.kind === 'UPDATE'
              ? 'Update this paper'
              : 'Add as a new paper'
          }
          cancelLabel="Back"
          onCancel={onBack}
          onImport={(choices) => void runImport(choices)}
        />
      ) : (
        <>
          {error !== null ? (
            <StyledError role="alert">{error}</StyledError>
          ) : target !== null && target.kind !== 'PARTS' ? (
            <div role="status">Comparing…</div>
          ) : null}
          <StyledActions>
            {target?.kind === 'PARTS' ? (
              <Button
                title="Continue"
                variant="primary"
                accent="blue"
                size="medium"
                onClick={onAddParts}
              />
            ) : null}
            <Button
              title="Back"
              variant="secondary"
              size="medium"
              onClick={onBack}
            />
          </StyledActions>
        </>
      )}
    </StyledContainer>
  );
};
