import { styled } from '@linaria/react';
import { useMemo, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { readPaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  StyledDataField,
  StyledDataInput,
  StyledDataList,
  StyledDataNotice,
  StyledDataRow,
  StyledDataStack,
  StyledDataText,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import {
  describeDataError,
  usePaperDataChange,
} from '@/local-db/research/linked-data/hooks/usePaperDataChange';
import { listOptionalParts } from '@/local-db/research/optional-passages/describeOptionalGroups';
import { planDissolveGroup } from '@/local-db/research/optional-passages/dissolveOptionalGroup';
import { OptionalGroupListItem } from '@/local-db/research/optional-passages/components/OptionalGroupListItem';
import {
  groupKeyFromName,
  type OptionalGroup,
} from '@/local-db/research/optional-passages/optionalGroups';
import { useOptionalGroups } from '@/local-db/research/optional-passages/useOptionalGroups';
import {
  type FigureLike,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { type ReviewerComment } from '@/local-db/research/revisions/reviewerComments';
import { REVIEWER_COMMENT_OBJECT_NAME } from '@/local-db/research/submission/submissionObjectSpecs';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

const StyledAddGroup = styled.div`
  align-items: flex-end;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

export const ManuscriptOptionalTab = () => {
  const { manuscriptId, manuscript, sections, figures, references } =
    usePaperData();
  const { applyChange } = usePaperDataChange();
  const {
    groups,
    isAvailable,
    addGroup,
    renameGroup,
    removeGroup,
    switchGroup,
  } = useOptionalGroups();
  const { flushPendingEdits } = useManuscriptSaveStatus();
  const { enqueueDialog } = useDialogManager();
  const { enqueueErrorSnackBar } = useSnackBar();
  const [newName, setNewName] = useState('');
  const parts = useMemo(
    () => listOptionalParts({ manuscript, sections, figures, references }),
    [figures, manuscript, references, sections],
  );
  const missingKeys = [...parts.keys()].filter(
    (key) => !groups.some((group) => group.key === key),
  );
  const newKey = groupKeyFromName(newName);
  const isTaken = groups.some(({ key }) => key === newKey);

  const add = async () => {
    if ((await addGroup(newName)) !== null) setNewName('');
  };

  const keepForGood = async (group: OptionalGroup) => {
    try {
      await flushPendingEdits();
      const stored = await readPaperRecords(
        getBridgeDataSource().db,
        manuscriptId,
      );
      const replies: ReviewerComment[] = await getBridgeDataSource()
        .db.table(REVIEWER_COMMENT_OBJECT_NAME)
        .where('manuscriptId')
        .equals(manuscriptId)
        .toArray();
      await applyChange(
        planDissolveGroup(
          {
            manuscript: stored.manuscript[0],
            sections: stored.manuscriptSection as SectionLike[],
            figures: stored.figure as FigureLike[],
            references: stored.reference as ReferenceLike[],
            replies,
          },
          group.key,
        ),
        `Kept “${group.name}” in the paper for good`,
      );
    } catch (error) {
      enqueueErrorSnackBar({
        message: describeDataError(error, 'Nothing was changed'),
      });
    }
  };

  const confirmKeep = (group: OptionalGroup) =>
    enqueueDialog({
      title: `Keep “${group.name}” for good?`,
      message:
        'Its passages become ordinary text, and its sections, figures and references always print. The words that stood in while it was off are taken away, and so is the group. The paper as it is now is saved in History first.',
      buttons: [
        { title: 'Cancel' },
        {
          title: 'Keep it',
          accent: 'blue',
          role: 'confirm',
          onClick: () => void keepForGood(group),
        },
      ],
    });

  return (
    <StyledDataStack>
      <StyledExportCard>
        <StyledExportCardHeader>
          <StyledExportCardTitle>Groups</StyledExportCardTitle>
          <StyledExportCardDescription>
            Material that is not decided yet, in groups you switch on or off as
            one. What is off stays in the editor, dimmed, and is left out of
            every export, count, number and check.
          </StyledExportCardDescription>
        </StyledExportCardHeader>
        {missingKeys.length > 0 ? (
          <StyledDataNotice role="alert">
            Some material belongs to a group this paper does not have, so it is
            left out: {missingKeys.join(', ')}
            <StyledDataRow>
              {missingKeys.map((key) => (
                <Button
                  key={key}
                  title={`Add the group “${key}”`}
                  variant="secondary"
                  size="medium"
                  disabled={!isAvailable}
                  onClick={() => void addGroup(key, key)}
                />
              ))}
            </StyledDataRow>
          </StyledDataNotice>
        ) : null}
        {groups.length === 0 ? (
          <StyledDataText>
            No groups yet. Add one here, then select words in a section and
            choose “Make optional”, or give a section, figure, table or
            reference a group in its details.
          </StyledDataText>
        ) : (
          <StyledDataList>
            {groups.map((group) => (
              <OptionalGroupListItem
                key={group.key}
                group={group}
                parts={parts.get(group.key) ?? []}
                onSwitch={(isOn) => switchGroup(group.key, isOn)}
                onRename={(name) => renameGroup(group.key, name)}
                onRemove={() => void removeGroup(group.key)}
                onKeepForGood={() => confirmKeep(group)}
              />
            ))}
          </StyledDataList>
        )}
        <StyledAddGroup>
          <StyledDataField>
            New group
            <StyledDataInput
              value={newName}
              placeholder="Aethalometer"
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && newKey !== '' && !isTaken) {
                  void add();
                }
              }}
            />
          </StyledDataField>
          <Button
            title="Add group"
            variant="secondary"
            size="medium"
            disabled={!isAvailable || newKey === '' || isTaken}
            onClick={() => void add()}
          />
        </StyledAddGroup>
      </StyledExportCard>
    </StyledDataStack>
  );
};
