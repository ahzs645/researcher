import { styled } from '@linaria/react';
import { useState } from 'react';
import { Tag } from 'twenty-ui/components';
import { IconDotsVertical } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchMenu } from '@/local-db/research/components/interface/ResearchMenu';
import { ResearchShowMore } from '@/local-db/research/components/interface/ResearchShowMore';
import {
  StyledDataCode,
  StyledDataHint,
  StyledDataInput,
  StyledDataItem,
  StyledDataList,
  StyledDataName,
  StyledDataRow,
  StyledDataSpacer,
  StyledDataText,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { type OptionalPart } from '@/local-db/research/optional-passages/describeOptionalGroups';
import { GroupSwitchPreviewView } from '@/local-db/research/optional-passages/components/GroupSwitchPreviewView';
import { type OptionalGroup } from '@/local-db/research/optional-passages/optionalGroups';

type OptionalGroupListItemProps = {
  group: OptionalGroup;
  parts: OptionalPart[];
  onSwitch: (isOn: boolean) => Promise<boolean>;
  onRename: (name: string) => Promise<boolean>;
  onRemove: () => void;
  onKeepForGood: () => void;
};

const PART_LABELS: Record<OptionalPart['kind'], string> = {
  PASSAGE: 'Passage',
  SECTION: 'Section',
  FIGURE: 'Figure or table',
  REFERENCE: 'Reference',
};

const LONGEST_EXCERPT = 160;
// More parts than this wait behind a button.
const SHOWN_PARTS = 3;

const excerpt = (text: string): string => {
  const line = text.trim().replace(/\s+/g, ' ');
  return line.length > LONGEST_EXCERPT
    ? `${line.slice(0, LONGEST_EXCERPT)}…`
    : line;
};

const StyledGroupActions = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
`;

export const OptionalGroupListItem = ({
  group,
  parts,
  onSwitch,
  onRename,
  onRemove,
  onKeepForGood,
}: OptionalGroupListItemProps) => {
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const run = async (action: Promise<boolean>, onDone: () => void) => {
    setIsBusy(true);
    if (await action) onDone();
    setIsBusy(false);
  };

  const partList = (
    <StyledDataList>
      {parts.map((part) => (
        <li key={part.id}>
          <StyledDataText>
            {PART_LABELS[part.kind]} <strong>{part.name}</strong>
            {part.place !== undefined ? ` in ${part.place}` : ''}
          </StyledDataText>
          {part.kind === 'PASSAGE' ? (
            <StyledDataHint>
              On:{' '}
              {part.words === undefined
                ? 'its words are missing'
                : `“${excerpt(part.words)}”`}
              {part.replacement?.trim() ? (
                <> · Off: “{excerpt(part.replacement)}”</>
              ) : (
                ' · Off: nothing'
              )}
            </StyledDataHint>
          ) : null}
        </li>
      ))}
    </StyledDataList>
  );

  return (
    <StyledDataItem>
      <StyledDataRow>
        {name === null ? (
          <StyledDataName>{group.name}</StyledDataName>
        ) : (
          <>
            <StyledDataInput
              aria-label={`New name for ${group.name}`}
              value={name}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
            <Button
              title="Save name"
              variant="secondary"
              size="medium"
              disabled={name.trim() === '' || isBusy}
              onClick={() =>
                void run(onRename(name.trim()), () => setName(null))
              }
            />
            <Button
              title="Cancel"
              variant="tertiary"
              size="medium"
              onClick={() => setName(null)}
            />
          </>
        )}
        <Tag
          color={group.isOn ? 'green' : 'gray'}
          text={group.isOn ? 'On' : 'Off'}
        />
        <StyledDataCode>{group.key}</StyledDataCode>
        <StyledDataSpacer />
        <StyledGroupActions>
          <Button
            title={
              isPreviewing ? 'Close' : group.isOn ? 'Switch off…' : 'Switch on…'
            }
            ariaLabel={`${isPreviewing ? 'Close' : group.isOn ? 'Switch off' : 'Switch on'} ${group.name}`}
            variant="secondary"
            size="medium"
            onClick={() => setIsPreviewing(!isPreviewing)}
          />
          <ResearchMenu
            title="More actions"
            ariaLabel={`More actions for ${group.name}`}
            Icon={IconDotsVertical}
            isIconOnly
            items={[
              {
                id: 'rename',
                title: 'Rename',
                onSelect: () => setName(group.name),
              },
              parts.length === 0
                ? {
                    id: 'delete',
                    title: 'Delete group',
                    isDanger: true,
                    onSelect: onRemove,
                  }
                : {
                    id: 'keep',
                    title: 'Keep it for good…',
                    hint: 'Its parts stay, and it can no longer be switched off',
                    onSelect: onKeepForGood,
                  },
            ]}
          />
        </StyledGroupActions>
      </StyledDataRow>
      {isPreviewing ? (
        <>
          <GroupSwitchPreviewView group={group} />
          <StyledDataRow>
            <Button
              title={group.isOn ? 'Switch it off' : 'Switch it on'}
              variant="primary"
              accent="blue"
              size="medium"
              disabled={isBusy}
              onClick={() =>
                void run(onSwitch(!group.isOn), () => setIsPreviewing(false))
              }
            />
            <StyledDataHint>
              Nothing is deleted. You can switch it back at any time.
            </StyledDataHint>
          </StyledDataRow>
        </>
      ) : null}
      {parts.length === 0 ? (
        <StyledDataHint>Nothing belongs to it yet</StyledDataHint>
      ) : parts.length <= SHOWN_PARTS ? (
        partList
      ) : (
        <ResearchShowMore
          id={`parts-of-${group.key}`}
          what={`${parts.length} parts`}
        >
          {partList}
        </ResearchShowMore>
      )}
    </StyledDataItem>
  );
};
