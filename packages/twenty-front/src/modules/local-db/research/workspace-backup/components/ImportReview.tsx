import { styled } from '@linaria/react';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchShowMore } from '@/local-db/research/components/interface/ResearchShowMore';
import { ImportConflictCard } from '@/local-db/research/workspace-backup/components/ImportConflictCard';
import {
  countOf,
  groupPlannedChanges,
  kindLabel,
  summarizePlan,
} from '@/local-db/research/workspace-backup/utils/describeImport';
import {
  loadBothVersions,
  type WorkspaceImportReview,
  type WorkspaceImportStores,
} from '@/local-db/research/workspace-archive/workspaceImport';
import { canKeepBoth } from '@/local-db/research/workspace-archive/workspaceMergeActions';
import {
  type MergeChoice,
  type MergeDecision,
} from '@/local-db/research/workspace-archive/workspaceMergePlan';

type ImportReviewProps = {
  stores: WorkspaceImportStores;
  review: WorkspaceImportReview;
  isImporting: boolean;
  error: string | null;
  // The ones in the file, not counting any the import itself makes.
  savePointCount: number;
  importLabel: string;
  cancelLabel: string;
  onCancel: () => void;
  onImport: (choices: ReadonlyMap<string, MergeChoice>) => void;
};

const LISTED_CHANGES = 40;
const SHORT_LIST = 5;

const DECISION_LABELS: Partial<Record<MergeDecision, string>> = {
  ADD: 'New',
  UPDATE: 'Updated',
  DELETE: 'Deleted',
};

const StyledReview = styled.div`
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[4]};
  min-width: 0;

  & h3 {
    font-size: ${themeCssVariables.font.size.md};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin: 0;
  }

  & ul {
    margin: ${themeCssVariables.spacing[1]} 0 0;
    padding-left: ${themeCssVariables.spacing[5]};
  }

  & li {
    overflow-wrap: anywhere;
  }
`;

const StyledCounts = styled.dl`
  display: grid;
  gap: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[3]};
  grid-template-columns: max-content 1fr;
  margin: 0;

  & dt {
    font-variant-numeric: tabular-nums;
    font-weight: ${themeCssVariables.font.weight.semiBold};
    text-align: right;
  }

  & dd {
    margin: 0;
  }
`;

const StyledNote = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
`;

const StyledStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledError = styled.div`
  color: ${themeCssVariables.font.color.danger};
`;

// What an import would do, and the questions only the author can answer.
// Nothing is written before the last button.
export const ImportReview = ({
  stores,
  review,
  isImporting,
  error,
  savePointCount,
  importLabel,
  cancelLabel,
  onCancel,
  onImport,
}: ImportReviewProps) => {
  const [choices, setChoices] = useState<ReadonlyMap<string, MergeChoice>>(
    new Map(),
  );
  const { plan } = review;
  const conflicts = plan.entries.filter(({ decision }) => decision === 'ASK');
  const openCount = conflicts.filter(({ key }) => !choices.has(key)).length;
  const groups = groupPlannedChanges(plan);

  const choose = (key: string, choice: MergeChoice) =>
    setChoices((current) => new Map(current).set(key, choice));
  const chooseForAll = (choice: MergeChoice) =>
    setChoices(
      new Map(
        conflicts.map((entry) => [
          entry.key,
          choice === 'BOTH' && !canKeepBoth(entry) ? 'MINE' : choice,
        ]),
      ),
    );

  return (
    <StyledReview>
      <StyledStack>
        <h3>What the import will do</h3>
        <StyledCounts>
          {summarizePlan(review).map(({ label, count }) => (
            <div key={label} style={{ display: 'contents' }}>
              <dt>{count}</dt>
              <dd>{label}</dd>
            </div>
          ))}
        </StyledCounts>
        <StyledNote>
          {savePointCount > 0
            ? `The file brings ${countOf(savePointCount, 'save point')}. `
            : 'The file brings no save points. '}
          Nothing is written until you confirm. Each paper that changes gets a
          save point first, so you can go back.
        </StyledNote>
      </StyledStack>

      {groups.length > 0 ? (
        <StyledStack>
          {groups.map(({ title, entries }) => (
            <div key={entries[0].key}>
              <strong>{title}</strong>
              <ResearchShowMore
                id={`import-${entries[0].key}`}
                what={countOf(entries.length, 'change')}
                isShownAtFirst={entries.length <= SHORT_LIST}
              >
                <ul>
                  {entries.slice(0, LISTED_CHANGES).map((entry) => (
                    <li key={entry.key}>
                      {DECISION_LABELS[entry.decision]}:{' '}
                      {kindLabel(entry.objectName)}, {entry.label}
                    </li>
                  ))}
                  {entries.length > LISTED_CHANGES ? (
                    <li>and {entries.length - LISTED_CHANGES} more</li>
                  ) : null}
                </ul>
              </ResearchShowMore>
            </div>
          ))}
        </StyledStack>
      ) : null}

      {conflicts.length > 0 ? (
        <StyledStack>
          <h3>Which version do you want?</h3>
          {conflicts.length > 1 ? (
            <StyledActions>
              <Button
                title="Keep all mine"
                variant="secondary"
                size="medium"
                disabled={isImporting}
                onClick={() => chooseForAll('MINE')}
              />
              <Button
                title="Take all from the file"
                variant="secondary"
                size="medium"
                disabled={isImporting}
                onClick={() => chooseForAll('THEIRS')}
              />
            </StyledActions>
          ) : null}
          {conflicts.map((entry) => (
            <ImportConflictCard
              key={entry.key}
              entry={entry}
              paperTitle={
                entry.aboutManuscriptId === undefined
                  ? undefined
                  : plan.paperTitles.get(entry.aboutManuscriptId)
              }
              choice={choices.get(entry.key)}
              isDisabled={isImporting}
              onChoose={(choice) => choose(entry.key, choice)}
              loadVersions={(conflict) =>
                loadBothVersions(stores.database, review, conflict)
              }
            />
          ))}
        </StyledStack>
      ) : null}

      {error !== null ? <StyledError role="alert">{error}</StyledError> : null}
      <StyledActions>
        <Button
          title={isImporting ? 'Importing…' : importLabel}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={isImporting || openCount > 0}
          onClick={() => onImport(choices)}
        />
        <Button
          title={cancelLabel}
          variant="secondary"
          size="medium"
          disabled={isImporting}
          onClick={onCancel}
        />
        {openCount > 0 ? (
          <StyledNote role="status">{openCount} left to decide</StyledNote>
        ) : null}
      </StyledActions>
    </StyledReview>
  );
};
