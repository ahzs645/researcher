import { styled } from '@linaria/react';
import { Toggle } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type CloudBackup } from '@/local-db/research/workspace-archive/cloud/cloudBackup';
import {
  AUTO_SAVE_INTERVALS,
  type CloudBackupState,
  KEEP_COUNTS,
} from '@/local-db/research/workspace-archive/cloud/cloudBackupState';
import {
  StyledCloudNote,
  StyledCloudSection,
} from '@/local-db/research/workspace-backup/components/CloudBackupStyles';
import { Select } from '@/ui/input/components/Select';

type CloudBackupOptionsProps = {
  cloudBackup: CloudBackup;
  settings: CloudBackupState;
};

const StyledOption = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
  grid-template-columns: max-content minmax(0, 1fr);

  & > div:last-child {
    grid-column: 2;
  }
`;

const StyledOptionRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;

  & label {
    color: ${themeCssVariables.font.color.primary};
    cursor: pointer;
  }
`;

const describeInterval = (minutes: number): string =>
  minutes < 60
    ? `${minutes} minutes`
    : minutes === 60
      ? 'hour'
      : `${minutes / 60} hours`;

export const CloudBackupOptions = ({
  cloudBackup,
  settings: { autoSave, keep },
}: CloudBackupOptionsProps) => (
  <StyledCloudSection>
    <StyledOption>
      <Toggle
        id="cloud-auto-save"
        value={autoSave.isOn}
        toggleSize="small"
        centered
        onChange={(isOn) => void cloudBackup.setAutoSave({ isOn })}
      />
      <StyledOptionRow>
        <label htmlFor="cloud-auto-save">
          Save by itself after changes, at most once every
        </label>
        <Select
          dropdownId="cloud-auto-save-interval"
          selectSizeVariant="small"
          dropdownWidthAuto
          value={autoSave.everyMinutes}
          options={AUTO_SAVE_INTERVALS.map((minutes) => ({
            value: minutes as number,
            label: describeInterval(minutes),
          }))}
          onChange={(everyMinutes) =>
            void cloudBackup.setAutoSave({ everyMinutes })
          }
        />
      </StyledOptionRow>
      <StyledCloudNote>
        Only while Researcher is open. Nothing is saved while it is closed.
        Google’s permission lasts about an hour and ends when you reload the
        page. After that a button, here and above your papers, asks you to
        continue.
      </StyledCloudNote>
    </StyledOption>
    <StyledOption>
      <Toggle
        id="cloud-keep"
        value={keep.isOn}
        toggleSize="small"
        centered
        onChange={(isOn) => void cloudBackup.setKeep({ isOn })}
      />
      <StyledOptionRow>
        <label htmlFor="cloud-keep">
          Tidy up: of this browser’s backups, keep only the newest
        </label>
        <Select
          dropdownId="cloud-keep-count"
          selectSizeVariant="small"
          dropdownWidthAuto
          value={keep.count}
          options={KEEP_COUNTS.map((count) => ({
            value: count as number,
            label: String(count),
          }))}
          onChange={(count) => void cloudBackup.setKeep({ count })}
        />
      </StyledOptionRow>
      <StyledCloudNote>
        {keep.isOn
          ? 'With each save, older ones go to Drive’s trash, where Google deletes them after 30 days. Backups of your other browsers stay.'
          : 'Off: every backup stays until you delete it in Drive.'}
      </StyledCloudNote>
    </StyledOption>
  </StyledCloudSection>
);
