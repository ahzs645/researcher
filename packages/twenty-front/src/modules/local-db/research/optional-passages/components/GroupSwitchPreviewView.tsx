import { useMemo } from 'react';

import { ManuscriptHistoryTextChange } from '@/local-db/research/components/composer/history/ManuscriptHistoryTextChange';
import {
  StyledDataHint,
  StyledDataNotice,
  StyledDataStack,
  StyledDataText,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { previewGroupSwitch } from '@/local-db/research/optional-passages/describeOptionalGroups';
import { type OptionalGroup } from '@/local-db/research/optional-passages/optionalGroups';

export const GroupSwitchPreviewView = ({ group }: { group: OptionalGroup }) => {
  const { manuscript, sections, figures, references, datasets } =
    usePaperData();
  const preview = useMemo(
    () =>
      previewGroupSwitch(
        { manuscript, sections, figures, references, datasets },
        group,
      ),
    [datasets, figures, group, manuscript, references, sections],
  );
  const { comes, goes, problems, wordsAfter, wordsBefore } = preview;
  const difference = wordsAfter - wordsBefore;

  return (
    <StyledDataStack>
      <StyledDataText>
        {group.isOn ? 'Switched off' : 'Switched on'}, the paper has{' '}
        {wordsAfter} words
        {difference === 0
          ? ', as now'
          : `, ${Math.abs(difference)} ${difference > 0 ? 'more' : 'fewer'} than now`}
        . Figures, tables and references are numbered again.
      </StyledDataText>
      {goes.length > 0 ? (
        <StyledDataText>Leaves the paper: {goes.join(', ')}</StyledDataText>
      ) : null}
      {comes.length > 0 ? (
        <StyledDataText>
          Comes into the paper: {comes.join(', ')}
        </StyledDataText>
      ) : null}
      {problems.length > 0 ? (
        <StyledDataNotice role="alert">
          Something in the rest of the paper would need attention:
          <ul>
            {problems.map(({ message }) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </StyledDataNotice>
      ) : null}
      {preview.sections.map(({ id, name, before, after }) => (
        <div key={id}>
          <StyledDataHint>{name}</StyledDataHint>
          <ManuscriptHistoryTextChange before={before} after={after} />
        </div>
      ))}
    </StyledDataStack>
  );
};
