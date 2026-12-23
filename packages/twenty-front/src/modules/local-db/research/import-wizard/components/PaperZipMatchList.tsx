import { styled } from '@linaria/react';
import { type DataSourceRecord } from 'twenty-shared/data-source';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  PAPER_PARTS,
  type PaperPart,
} from '@/local-db/research/workspace-archive/paperZipFields';
import {
  type LocalPaperParts,
  type PaperZipMatches,
} from '@/local-db/research/workspace-archive/paperZipMatch';
import { type PaperZip } from '@/local-db/research/workspace-archive/paperZipRead';

type PaperZipMatchListProps = {
  manifest: PaperZip['manifest'];
  matches: PaperZipMatches;
  local: LocalPaperParts;
  isDisabled: boolean;
  onChange: (
    part: PaperPart,
    entryKey: string,
    recordId: string | null,
  ) => void;
};

const PART_LABELS: Record<PaperPart, string> = {
  sections: 'Sections',
  figures: 'Figures and tables',
  references: 'References',
};

const StyledList = styled.div`
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]};

  & h3 {
    font-size: ${themeCssVariables.font.size.md};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin: 0;
  }

  & summary {
    cursor: pointer;
  }
`;

const StyledNote = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
`;

const StyledRow = styled.label`
  align-items: center;
  display: grid;
  gap: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[3]};
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  overflow-wrap: anywhere;
  padding: ${themeCssVariables.spacing[1]} 0 ${themeCssVariables.spacing[1]}
    ${themeCssVariables.spacing[4]};

  & select {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    color: ${themeCssVariables.font.color.primary};
    font: inherit;
    height: 28px;
    min-width: 0;
    width: 100%;
  }
`;

const partLabel = (part: Record<string, unknown> | DataSourceRecord): string =>
  [part.name, part.refKey, part.citationKey].find(
    (value): value is string => typeof value === 'string' && value !== '',
  ) ?? 'Untitled';

export const PaperZipMatchList = ({
  manifest,
  matches,
  local,
  isDisabled,
  onChange,
}: PaperZipMatchListProps) => (
  <StyledList>
    <h3>Check what belongs together</h3>
    <StyledNote>
      This ZIP does not say which part of the paper is which, so they were
      matched by title and key. On the left is the ZIP, on the right this paper.
    </StyledNote>
    {PAPER_PARTS.filter((part) => manifest[part].length > 0).map((part) => {
      const entries = manifest[part];
      const records = local[part];
      const matchOf = (key: string) => matches[part][key] ?? null;
      const usedIds = new Set(entries.map(({ key }) => matchOf(key)));
      // One that was deleted here since is matched, but not in the list.
      const isListed = (id: string) =>
        records.some((record) => record.id === id);
      const matchedCount = entries.filter(
        ({ key }) => matchOf(key) !== null,
      ).length;
      return (
        <details
          key={part}
          open={matchedCount < entries.length && records.length > 0}
        >
          <summary>
            {PART_LABELS[part]}: {matchedCount} of {entries.length} matched
          </summary>
          {entries.map((entry) => {
            const match = matchOf(entry.key);
            return (
              <StyledRow key={entry.key}>
                {partLabel(entry)}
                <select
                  value={match ?? ''}
                  disabled={isDisabled}
                  onChange={(event) =>
                    onChange(part, entry.key, event.target.value || null)
                  }
                >
                  <option value="">Add as new</option>
                  {match !== null && !isListed(match) ? (
                    <option value={match}>One you deleted here</option>
                  ) : null}
                  {records.map((record) => (
                    <option
                      key={record.id}
                      value={record.id}
                      disabled={record.id !== match && usedIds.has(record.id)}
                    >
                      {partLabel(record)}
                    </option>
                  ))}
                </select>
              </StyledRow>
            );
          })}
        </details>
      );
    })}
  </StyledList>
);
