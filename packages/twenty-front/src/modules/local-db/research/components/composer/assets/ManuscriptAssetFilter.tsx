import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchSelect } from '@/local-db/research/components/interface/ResearchSelect';
import { StyledResearchInput } from '@/local-db/research/components/interface/ResearchFields';
import { type AssetFilter } from '@/local-db/research/components/composer/assets/findAssets';

type ManuscriptAssetFilterProps = {
  filter: AssetFilter;
  kinds: string[];
  shownCount: number;
  totalCount: number;
  problemCount: number;
  onChange: (filter: AssetFilter) => void;
};

const KIND_LABELS: Record<string, string> = {
  FIGURE: 'Figures',
  TABLE: 'Tables',
  EQUATION: 'Equations',
  SCHEME: 'Schemes',
  BOX: 'Boxes',
};

const StyledFilter = styled.div`
  align-items: center;
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-wrap: wrap;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[3]};
`;

const StyledSearch = styled(StyledResearchInput)`
  flex: 0 1 260px;
  min-width: 160px;
  width: auto;
`;

const StyledOption = styled.label`
  align-items: center;
  cursor: pointer;
  display: inline-flex;
  gap: ${themeCssVariables.spacing[1]};
  min-height: 24px;
`;

const StyledCount = styled.span`
  margin-left: auto;
`;

export const ManuscriptAssetFilter = ({
  filter,
  kinds,
  shownCount,
  totalCount,
  problemCount,
  onChange,
}: ManuscriptAssetFilterProps) => (
  <StyledFilter>
    <StyledSearch
      type="search"
      aria-label="Search figures, tables and equations"
      placeholder="Search number, title or key…"
      value={filter.search}
      onChange={(event) => onChange({ ...filter, search: event.target.value })}
    />
    <ResearchSelect
      aria-label="Show"
      value={filter.kind}
      onChange={(event) => onChange({ ...filter, kind: event.target.value })}
    >
      <option value="ALL">All kinds</option>
      {kinds.map((kind) => (
        <option key={kind} value={kind}>
          {KIND_LABELS[kind] ?? kind.toLowerCase()}
        </option>
      ))}
    </ResearchSelect>
    {problemCount > 0 || filter.isOnlyProblems ? (
      <StyledOption>
        <input
          type="checkbox"
          checked={filter.isOnlyProblems}
          onChange={(event) =>
            onChange({ ...filter, isOnlyProblems: event.target.checked })
          }
        />
        Only what needs work ({problemCount})
      </StyledOption>
    ) : null}
    <StyledCount role="status">
      {shownCount === totalCount
        ? `${totalCount} in this paper`
        : `${shownCount} of ${totalCount} shown`}
    </StyledCount>
  </StyledFilter>
);
