import { styled } from '@linaria/react';
import { useState } from 'react';
import { IconUser } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchSidePanel } from '@/local-db/research/components/interface/ResearchSidePanel';
import { ResearchSidePanelButton } from '@/local-db/research/components/interface/ResearchSidePanelButton';
import { ResearchStatus } from '@/local-db/research/components/interface/ResearchStatus';
import { useHeldRecord } from '@/local-db/research/components/composer/hooks/useHeldRecord';
import { useManuscriptDraft } from '@/local-db/research/components/composer/hooks/useManuscriptDraft';
import { type ManuscriptRecord } from '@/local-db/research/components/composer/manuscriptComposerData';

import {
  CONTRIBUTOR_ROLES,
  type ContributorDetail,
  contributorNameKey,
  type ContributorRole,
  normalizeOrcid,
  parseContributorDetails,
  serializeContributorDetails,
  submissionAuthors,
  unmatchedContributorDetails,
} from '@/local-db/research/submission/contributorDetails';
import { useSubmissionRecords } from '@/local-db/research/submission/hooks/useSubmissionRecords';
import {
  StyledActions,
  StyledCard,
  StyledCardTitle,
  StyledField,
  StyledFields,
  StyledHint,
  StyledInput,
  StyledOption,
  StyledRow,
  StyledRowCopy,
  StyledRows,
  StyledRowTitle,
  StyledSelect,
} from './submissionCardStyles';

type AuthorDetailsCardProps = {
  manuscript: ManuscriptRecord;
  sectionCount: number;
  onChanged: () => Promise<unknown>;
};

const SOURCE = 'author-details';

const panelIdOf = (authorId: string) => `author-${authorId}`;

const isWrongOrcid = ({ orcid }: ContributorDetail): boolean =>
  orcid !== undefined &&
  orcid.length > 0 &&
  normalizeOrcid(orcid) === undefined;

const StyledRoles = styled.fieldset`
  border: 0;
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  margin: 0;
  padding: 0;

  & > legend {
    color: ${themeCssVariables.font.color.secondary};
    font-size: ${themeCssVariables.font.size.sm};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin-bottom: ${themeCssVariables.spacing[2]};
    padding: 0;
  }
`;

export const AuthorDetailsCard = ({
  manuscript,
  sectionCount,
  onChanged,
}: AuthorDetailsCardProps) => {
  useHeldRecord('manuscript', {
    id: manuscript.id,
    contributorDetails: manuscript.contributorDetails,
  });
  const [details, setDetails] = useState(() =>
    parseContributorDetails(manuscript.contributorDetails),
  );
  // What this form last read or stored. Compared with the record itself, a
  // change from another tab would make the old text here look unsaved.
  const [savedValue, setSavedValue] = useState(() =>
    serializeContributorDetails(details),
  );
  const { saveFields } = useSubmissionRecords({
    manuscriptId: manuscript.id,
    sectionCount,
    onChanged,
  });
  const value = serializeContributorDetails(details);
  const save = async (next = details) => {
    const contributorDetails = serializeContributorDetails(next);
    if (contributorDetails === savedValue) return true;
    const isSaved = await saveFields({ contributorDetails }, SOURCE);
    if (isSaved) setSavedValue(contributorDetails);
    return isSaved;
  };
  useManuscriptDraft({
    source: SOURCE,
    value,
    isDirty: value !== savedValue,
    save: () => save(),
  });

  const current = {
    ...manuscript,
    contributorDetails: JSON.stringify(details),
  };
  const authors = submissionAuthors(current);
  const unmatched = unmatchedContributorDetails(current);

  const detailOf = (name: string): ContributorDetail =>
    details.find(
      (detail) => contributorNameKey(detail.name) === contributorNameKey(name),
    ) ?? { name, roles: [] };
  const withDetail = (
    name: string,
    change: Partial<ContributorDetail>,
  ): ContributorDetail[] => [
    ...details.filter(
      (detail) => contributorNameKey(detail.name) !== contributorNameKey(name),
    ),
    { ...detailOf(name), name, ...change },
  ];
  const changeText = (name: string, change: Partial<ContributorDetail>) =>
    setDetails(withDetail(name, change));
  const toggleRole = (
    name: string,
    role: ContributorRole,
    isChosen: boolean,
  ) => {
    const { roles } = detailOf(name);
    const next = withDetail(name, {
      roles: isChosen
        ? [...roles, role]
        : roles.filter((candidate) => candidate !== role),
    });
    setDetails(next);
    void save(next);
  };

  return (
    <StyledCard>
      <StyledCardTitle>About each author</StyledCardTitle>
      <StyledHint>
        For the journal’s registration form and the author contributions. The
        names, their order and the affiliations come from the front matter
        above, once it is saved.
      </StyledHint>
      {authors.length === 0 ? (
        <StyledHint>There are no authors yet.</StyledHint>
      ) : null}
      <StyledRows>
        {authors.map(({ id, name, initials }) => {
          const detail = detailOf(name);
          const facts = [
            detail.orcid ? `ORCID ${detail.orcid}` : 'no ORCID iD',
            detail.email || 'no email',
            `initials ${detail.initials || initials}`,
            detail.roles.length > 0 ? detail.roles.join(', ') : 'no roles yet',
          ];
          return (
            <StyledRow key={id}>
              <StyledRowCopy>
                <StyledRowTitle>{name}</StyledRowTitle>
                <StyledHint>{facts.join(' · ')}</StyledHint>
                {isWrongOrcid(detail) ? (
                  <ResearchStatus kind="problem">
                    This is not an ORCID iD. Check each digit.
                  </ResearchStatus>
                ) : null}
              </StyledRowCopy>
              <ResearchSidePanelButton
                panelId={panelIdOf(id)}
                title="Author details"
                ariaLabel={`Author details of ${name}`}
                Icon={IconUser}
              />
            </StyledRow>
          );
        })}
        {unmatched.map((detail) => (
          <StyledRow key={detail.name}>
            <StyledRowCopy>
              <StyledRowTitle>{detail.name}</StyledRowTitle>
              <StyledHint>
                Not among the authors any more. If the name was changed, say who
                this is.
              </StyledHint>
            </StyledRowCopy>
            <StyledActions>
              <StyledSelect
                aria-label={`${detail.name} is now`}
                value=""
                onChange={(event) => {
                  const next = [
                    ...details.filter(
                      ({ name }) =>
                        name !== detail.name &&
                        contributorNameKey(name) !==
                          contributorNameKey(event.target.value),
                    ),
                    { ...detail, name: event.target.value },
                  ];
                  setDetails(next);
                  void save(next);
                }}
              >
                <option value="">Is now…</option>
                {authors.map(({ id, name }) => (
                  <option key={id} value={name}>
                    {name}
                  </option>
                ))}
              </StyledSelect>
              <Button
                title="Forget"
                variant="tertiary"
                size="small"
                onClick={() => {
                  const next = details.filter(
                    ({ name }) => name !== detail.name,
                  );
                  setDetails(next);
                  void save(next);
                }}
              />
            </StyledActions>
          </StyledRow>
        ))}
      </StyledRows>
      {authors.map(({ id, name, initials }) => {
        const detail = detailOf(name);
        return (
          <ResearchSidePanel
            key={id}
            panelId={panelIdOf(id)}
            title="Author details"
            subject={name}
          >
            <StyledFields>
              <StyledField>
                ORCID iD
                <StyledInput
                  aria-label={`${name} ORCID iD`}
                  aria-invalid={isWrongOrcid(detail)}
                  placeholder="0000-0000-0000-0000"
                  value={detail.orcid ?? ''}
                  onChange={(event) =>
                    changeText(name, { orcid: event.target.value })
                  }
                  onBlur={(event) => {
                    const next = withDetail(name, {
                      orcid:
                        normalizeOrcid(event.target.value) ??
                        event.target.value.trim(),
                    });
                    setDetails(next);
                    void save(next);
                  }}
                />
                {isWrongOrcid(detail)
                  ? 'This is not an ORCID iD. Check each digit.'
                  : null}
              </StyledField>
              <StyledField>
                Email
                <StyledInput
                  aria-label={`${name} email`}
                  type="email"
                  value={detail.email ?? ''}
                  onChange={(event) =>
                    changeText(name, { email: event.target.value })
                  }
                  onBlur={() => void save()}
                />
              </StyledField>
              <StyledField>
                Initials in the statement
                <StyledInput
                  aria-label={`${name} initials`}
                  placeholder={initials}
                  value={detail.initials ?? ''}
                  onChange={(event) =>
                    changeText(name, { initials: event.target.value })
                  }
                  onBlur={() => void save()}
                />
              </StyledField>
            </StyledFields>
            <StyledRoles>
              <legend>Contributor roles (CRediT)</legend>
              {CONTRIBUTOR_ROLES.map((role) => (
                <StyledOption key={role}>
                  <input
                    type="checkbox"
                    aria-label={`${name}: ${role}`}
                    checked={detail.roles.includes(role)}
                    onChange={(event) =>
                      toggleRole(name, role, event.target.checked)
                    }
                  />
                  {role}
                </StyledOption>
              ))}
            </StyledRoles>
          </ResearchSidePanel>
        );
      })}
    </StyledCard>
  );
};
