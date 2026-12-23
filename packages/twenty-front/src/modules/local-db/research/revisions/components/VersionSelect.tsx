import {
  formatSavePointTime,
  savePointName,
} from '@/local-db/research/components/composer/history/manuscriptHistoryLabels';
import { type SavePoint } from '@/local-db/research/history/researchHistoryTypes';
import { CURRENT_VERSION } from '@/local-db/research/revisions/hooks/usePaperVersions';
import {
  StyledField,
  StyledSelect,
} from '@/local-db/research/submission/components/submissionCardStyles';

type VersionSelectProps = {
  label: string;
  value: string;
  savePoints: SavePoint[];
  offersCurrent: boolean;
  onChange: (versionId: string) => void;
};

export const VersionSelect = ({
  label,
  value,
  savePoints,
  offersCurrent,
  onChange,
}: VersionSelectProps) => (
  <StyledField>
    {label}
    <StyledSelect
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {offersCurrent ? (
        <option value={CURRENT_VERSION}>The paper as it is now</option>
      ) : (
        <option value="">Choose a version</option>
      )}
      {savePoints.map((savePoint) => (
        <option key={savePoint.id} value={savePoint.id}>
          {savePointName(savePoint)}, {formatSavePointTime(savePoint.createdAt)}
        </option>
      ))}
    </StyledSelect>
  </StyledField>
);
