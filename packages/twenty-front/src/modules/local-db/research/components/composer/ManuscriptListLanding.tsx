import { styled } from '@linaria/react';
import { isDefined } from 'twenty-shared/utils';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { useMemo, useState } from 'react';

import { ResearchSelect } from '@/local-db/research/components/interface/ResearchSelect';
import { StyledResearchInput } from '@/local-db/research/components/interface/ResearchFields';
import {
  type ManuscriptRecord,
  type SectionRecord,
} from '@/local-db/research/components/composer/manuscriptComposerData';

type ManuscriptListLandingProps = {
  manuscripts: ManuscriptRecord[];
  sections: SectionRecord[];
  onOpen: (manuscriptId: string) => void;
};

const StyledTable = styled.table`
  border-collapse: collapse;
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.md};
  width: 100%;

  /* A phone shows the title, the status and the date. */
  @media (max-width: 600px) {
    & :is(th, td):is(:nth-child(2), :nth-child(4), :nth-child(n + 6)) {
      display: none;
    }
  }
`;

const StyledControls = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledControl = styled(StyledResearchInput)`
  min-width: min(280px, 100%);
  width: auto;
`;

const StyledHeaderCell = styled.th`
  border-bottom: 1px solid ${themeCssVariables.border.color.medium};
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.sm};
  font-weight: ${themeCssVariables.font.weight.medium};
  padding: ${themeCssVariables.spacing[2]};
  text-align: left;
  white-space: nowrap;
`;

const StyledRow = styled.tr`
  cursor: pointer;

  &:hover {
    background: ${themeCssVariables.background.transparent.light};
  }
`;

const StyledCell = styled.td`
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  padding: ${themeCssVariables.spacing[2]};
  vertical-align: top;
`;

const StyledTitle = styled.button`
  background: none;
  border: 0;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  font-size: ${themeCssVariables.font.size.md};
  font-weight: ${themeCssVariables.font.weight.semiBold};
  min-height: 24px;
  padding: 0;
  text-align: left;
  text-decoration: underline;
  text-underline-offset: 3px;
`;

const StyledMuted = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
`;

const StyledNumeric = styled(StyledCell)`
  text-align: right;
  white-space: nowrap;
`;

const humanize = (value: string | null | undefined): string =>
  isDefined(value) && value.length > 0
    ? value
        .toLowerCase()
        .split('_')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    : '—';

export const ManuscriptListLanding = ({
  manuscripts,
  sections,
  onOpen,
}: ManuscriptListLandingProps) => {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'modified' | 'status' | 'title'>('modified');
  const statsByManuscript = new Map<
    string,
    { sections: number; words: number }
  >();
  for (const section of sections) {
    const owningId = section.manuscript?.id;
    if (!isDefined(owningId)) continue;
    const current = statsByManuscript.get(owningId) ?? {
      sections: 0,
      words: 0,
    };
    statsByManuscript.set(owningId, {
      sections: current.sections + 1,
      words: current.words + (section.wordCount ?? 0),
    });
  }
  const visibleManuscripts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return manuscripts
      .filter(
        (manuscript) =>
          query.length === 0 ||
          [manuscript.name, manuscript.targetVenue, manuscript.status]
            .filter((value): value is string => typeof value === 'string')
            .some((value) => value.toLocaleLowerCase().includes(query)),
      )
      .sort((first, second) => {
        if (sort === 'title') {
          return (first.name ?? '').localeCompare(second.name ?? '');
        }
        if (sort === 'status') {
          return (first.status ?? '').localeCompare(second.status ?? '');
        }
        const firstModified = Date.parse(first.updatedAt ?? '');
        const secondModified = Date.parse(second.updatedAt ?? '');
        return (
          (Number.isFinite(secondModified) ? secondModified : 0) -
          (Number.isFinite(firstModified) ? firstModified : 0)
        );
      });
  }, [manuscripts, search, sort]);

  return (
    <>
      <StyledControls>
        <StyledControl
          aria-label="Search manuscripts"
          placeholder="Search title, venue, or status…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <ResearchSelect
          aria-label="Sort manuscripts"
          value={sort}
          onChange={(event) =>
            setSort(event.target.value as 'modified' | 'status' | 'title')
          }
        >
          <option value="modified">Recently modified</option>
          <option value="title">Title</option>
          <option value="status">Status</option>
        </ResearchSelect>
      </StyledControls>
      <StyledTable>
        <thead>
          <tr>
            <StyledHeaderCell scope="col">Title</StyledHeaderCell>
            <StyledHeaderCell scope="col">Type</StyledHeaderCell>
            <StyledHeaderCell scope="col">Status</StyledHeaderCell>
            <StyledHeaderCell scope="col">Target venue</StyledHeaderCell>
            <StyledHeaderCell scope="col">Modified</StyledHeaderCell>
            <StyledHeaderCell scope="col">Sections</StyledHeaderCell>
            <StyledHeaderCell scope="col">Words</StyledHeaderCell>
          </tr>
        </thead>
        <tbody>
          {visibleManuscripts.map((manuscript) => {
            const stats = statsByManuscript.get(manuscript.id) ?? {
              sections: 0,
              words: 0,
            };
            return (
              // The title is the button; the rest of the row only helps a mouse.
              <StyledRow
                key={manuscript.id}
                onClick={() => onOpen(manuscript.id)}
              >
                <StyledCell>
                  <StyledTitle
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpen(manuscript.id);
                    }}
                  >
                    {manuscript.name ?? 'Untitled manuscript'}
                  </StyledTitle>
                </StyledCell>
                <StyledCell>
                  <StyledMuted>
                    {humanize(manuscript.manuscriptType)}
                  </StyledMuted>
                </StyledCell>
                <StyledCell>
                  <StyledMuted>{humanize(manuscript.status)}</StyledMuted>
                </StyledCell>
                <StyledCell>
                  <StyledMuted>{manuscript.targetVenue ?? '—'}</StyledMuted>
                </StyledCell>
                <StyledCell>
                  <StyledMuted>
                    {isDefined(manuscript.updatedAt) &&
                    Number.isFinite(Date.parse(manuscript.updatedAt))
                      ? new Date(manuscript.updatedAt).toLocaleDateString()
                      : '—'}
                  </StyledMuted>
                </StyledCell>
                <StyledNumeric>
                  <StyledMuted>{stats.sections}</StyledMuted>
                </StyledNumeric>
                <StyledNumeric>
                  <StyledMuted>{stats.words.toLocaleString()}</StyledMuted>
                </StyledNumeric>
              </StyledRow>
            );
          })}
        </tbody>
      </StyledTable>
    </>
  );
};
