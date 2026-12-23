import { isNonEmptyString } from '@sniptt/guards';

import {
  type ManuscriptAuthor,
  parseManuscriptAffiliations,
  parseManuscriptAuthors,
} from '@/local-db/research/manuscript/manuscriptContributors';

// What a journal asks about each author beyond the title page. The author line
// stays the one list of who the authors are and in which order; this adds to
// it by name, so a paper with only an author line needs nothing here.

// https://credit.niso.org, in its own wording and order.
export const CONTRIBUTOR_ROLES = [
  'Conceptualization',
  'Data curation',
  'Formal analysis',
  'Funding acquisition',
  'Investigation',
  'Methodology',
  'Project administration',
  'Resources',
  'Software',
  'Supervision',
  'Validation',
  'Visualization',
  'Writing – original draft',
  'Writing – review & editing',
] as const;

export type ContributorRole = (typeof CONTRIBUTOR_ROLES)[number];

export type ContributorDetail = {
  name: string;
  orcid?: string;
  email?: string;
  // Only where the letters of the name do not serve.
  initials?: string;
  roles: ContributorRole[];
};

export type SubmissionAuthor = ManuscriptAuthor & {
  affiliations: string[];
  orcid?: string;
  email?: string;
  initials: string;
  roles: ContributorRole[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const optionalText = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : undefined;

export const parseContributorDetails = (
  value: string | null | undefined,
): ContributorDetail[] => {
  if (!isNonEmptyString(value)) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((item): ContributorDetail[] => {
    if (!isRecord(item)) return [];
    const name = optionalText(item.name);
    if (name === undefined) return [];
    const roles = Array.isArray(item.roles) ? item.roles : [];
    const orcid = optionalText(item.orcid);
    const email = optionalText(item.email);
    const initials = optionalText(item.initials);
    return [
      {
        name,
        ...(orcid === undefined ? {} : { orcid }),
        ...(email === undefined ? {} : { email }),
        ...(initials === undefined ? {} : { initials }),
        roles: CONTRIBUTOR_ROLES.filter((role) => roles.includes(role)),
      },
    ];
  });
};

const isEmptyDetail = (detail: ContributorDetail): boolean =>
  detail.roles.length === 0 &&
  !isNonEmptyString(detail.orcid) &&
  !isNonEmptyString(detail.email) &&
  !isNonEmptyString(detail.initials);

export const serializeContributorDetails = (
  details: ContributorDetail[],
): string => {
  const filled = details.filter((detail) => !isEmptyDetail(detail));
  return filled.length === 0 ? '' : JSON.stringify(filled);
};

export const contributorNameKey = (name: string): string =>
  name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s.]+/g, ' ')
    .trim();

// Undefined for something that is not an ORCID iD. The last character is a
// check digit (ISO 7064, 11-2), so a mistyped number is caught.
export const normalizeOrcid = (value: string): string | undefined => {
  const digits = value
    .trim()
    .replace(/^(?:https?:\/\/)?(?:www\.)?orcid\.org\//i, '')
    .replace(/[\s-–]/g, '')
    .toUpperCase();
  if (!/^\d{15}[\dX]$/.test(digits)) return undefined;
  const total = [...digits.slice(0, 15)].reduce(
    (sum, digit) => (sum + Number(digit)) * 2,
    0,
  );
  const check = (12 - (total % 11)) % 11;
  if (digits[15] !== (check === 10 ? 'X' : String(check))) return undefined;
  return digits.match(/.{4}/g)?.join('-');
};

export const initialsOf = (name: string): string =>
  name
    .split(/[\s.]+/)
    .filter((part) => part.length > 0)
    .map((part) =>
      part
        .split('-')
        .map((piece) => [...piece][0] ?? '')
        .join('-'),
    )
    .join('')
    .replace(/[^\p{L}-]/gu, '')
    .replace(/^-|-$/g, '');

// Two authors with the same initials would leave a reader guessing, so each
// takes more letters of the last name until they differ.
const distinctInitials = (names: string[]): string[] => {
  const short = names.map(initialsOf);
  return short.map((initials, index) => {
    const twins = short.flatMap((other, twin) =>
      other === initials && twin !== index ? [names[twin]] : [],
    );
    if (twins.length === 0) return initials;
    const lastName = (name: string) => name.split(/\s+/).at(-1) ?? '';
    const own = lastName(names[index]);
    for (let extra = 1; extra < own.length; extra += 1) {
      const letters = own.slice(1, 1 + extra);
      if (
        twins.every((twin) => lastName(twin).slice(1, 1 + extra) !== letters)
      ) {
        return `${initials}${letters}`;
      }
    }
    return `${initials}${index + 1}`;
  });
};

export const submissionAuthors = (manuscript: {
  authorLine?: string | null;
  affiliations?: string | null;
  contributorDetails?: string | null;
}): SubmissionAuthor[] => {
  const affiliations = parseManuscriptAffiliations(manuscript.affiliations);
  const authors = parseManuscriptAuthors(
    manuscript.authorLine,
    affiliations,
  ).filter((author) => author.name.length > 0);
  const detailByName = new Map(
    parseContributorDetails(manuscript.contributorDetails).map((detail) => [
      contributorNameKey(detail.name),
      detail,
    ]),
  );
  const initials = distinctInitials(authors.map((author) => author.name));
  return authors.map((author, index) => {
    const detail = detailByName.get(contributorNameKey(author.name));
    return {
      ...author,
      affiliations: affiliations
        .filter(({ id }) => author.affiliationIds.includes(id))
        .map(({ name }) => name),
      ...(detail?.orcid === undefined ? {} : { orcid: detail.orcid }),
      ...(detail?.email === undefined ? {} : { email: detail.email }),
      initials: detail?.initials ?? initials[index],
      roles: detail?.roles ?? [],
    };
  });
};

// Details of someone the author line no longer names, after a name was
// changed or an author was removed.
export const unmatchedContributorDetails = (manuscript: {
  authorLine?: string | null;
  affiliations?: string | null;
  contributorDetails?: string | null;
}): ContributorDetail[] => {
  const names = new Set(
    submissionAuthors(manuscript).map(({ name }) => contributorNameKey(name)),
  );
  return parseContributorDetails(manuscript.contributorDetails).filter(
    ({ name }) => !names.has(contributorNameKey(name)),
  );
};

const joinWords = (words: string[]): string =>
  words.length < 2
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

const roleInSentence = (role: ContributorRole): string =>
  role.charAt(0).toLowerCase() + role.slice(1);

// Only what the author ticked, in the taxonomy's words: “AB: conceptualization
// and software. CD: supervision.” Empty while nobody has a role.
export const contributionStatement = (authors: SubmissionAuthor[]): string =>
  authors
    .filter(({ roles }) => roles.length > 0)
    .map(
      ({ initials, roles }) =>
        `${initials}: ${joinWords(roles.map(roleInSentence))}.`,
    )
    .join(' ');
