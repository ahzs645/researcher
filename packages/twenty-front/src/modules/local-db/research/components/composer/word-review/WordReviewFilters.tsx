import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchSelect } from '@/local-db/research/components/interface/ResearchSelect';

import {
  filterEntries,
  NOBODY,
  type ReviewEntry,
  type ReviewFilter,
  type ReviewShown,
} from './wordReviewEntries';

type WordReviewFiltersProps = {
  entries: ReviewEntry[];
  authors: string[];
  filter: ReviewFilter;
  onChange: (filter: ReviewFilter) => void;
};

const SHOWN_LABELS: Array<{ value: ReviewShown; label: string }> = [
  { value: 'ALL', label: 'Everything' },
  { value: 'OPEN', label: 'Still to decide' },
  { value: 'CAREFUL', label: 'Needs a closer look' },
  { value: 'CHANGES', label: 'Changes to the text' },
  { value: 'COMMENTS', label: 'Comments' },
  { value: 'UNTRACKED', label: 'Made without Track Changes' },
];

const StyledFilters = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[3]};

  & label {
    align-items: center;
    color: ${themeCssVariables.font.color.secondary};
    display: flex;
    font-size: ${themeCssVariables.font.size.sm};
    gap: ${themeCssVariables.spacing[2]};
    min-width: 0;
  }
`;

export const WordReviewFilters = ({
  entries,
  authors,
  filter,
  onChange,
}: WordReviewFiltersProps) => (
  <StyledFilters>
    <label>
      Show
      <ResearchSelect
        value={filter.shown}
        onChange={(event) =>
          onChange({ ...filter, shown: event.target.value as ReviewShown })
        }
      >
        {SHOWN_LABELS.map(({ value, label }) => (
          <option key={value} value={value}>
            {label} (
            {filterEntries(entries, { ...filter, shown: value }).length})
          </option>
        ))}
      </ResearchSelect>
    </label>
    {authors.length > 1 ? (
      <label>
        From
        <ResearchSelect
          value={filter.author === null ? 'everyone' : `one:${filter.author}`}
          onChange={(event) =>
            onChange({
              ...filter,
              author:
                event.target.value === 'everyone'
                  ? null
                  : event.target.value.slice('one:'.length),
            })
          }
        >
          <option value="everyone">Everyone</option>
          {authors.map((author) => (
            <option key={author} value={`one:${author}`}>
              {author === NOBODY ? 'No name in the file' : author}
            </option>
          ))}
        </ResearchSelect>
      </label>
    ) : null}
  </StyledFilters>
);
