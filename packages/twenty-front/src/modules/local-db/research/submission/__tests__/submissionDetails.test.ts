import {
  contributionStatement,
  initialsOf,
  normalizeOrcid,
  parseContributorDetails,
  serializeContributorDetails,
  submissionAuthors,
  unmatchedContributorDetails,
} from '@/local-db/research/submission/contributorDetails';
import {
  availabilityStatement,
  normalizeDoi,
  parseResearchAssets,
  referenceKeyOfAsset,
  serializeResearchAssets,
} from '@/local-db/research/submission/researchAssets';
import {
  findPlaceholders,
  statementPlaceholder,
} from '@/local-db/research/submission/submissionPlaceholders';

describe('findPlaceholders', () => {
  it.each([
    '[Authors to be added]',
    '[TODO: numbers]',
    'TBD',
    '[insert name]',
    '[???]',
    'XXX',
    '{{site count}}',
    'Lorem ipsum',
    '10.xxxx/zenodo.1',
    statementPlaceholder('Data availability'),
  ])('finds %s', (placeholder) => {
    expect(findPlaceholders(`Some text ${placeholder} and more.`)).toHaveLength(
      1,
    );
  });

  it.each([
    'Cited [@todo2020] and [#fig-to-be-added].',
    'The value is to be added to the total.',
    'The interval [0, 1] and [sic].',
    'XX chromosomes. $x_{xx}$',
    'What? Really?',
  ])('leaves %s alone', (text) => {
    expect(findPlaceholders(text)).toEqual([]);
  });
});

describe('contributor details', () => {
  const manuscript = {
    authorLine: 'Ada Birch [1,1*]; Carl-Otto Dune [2]; Anna Berg [1]',
    affiliations: '1 First\n2 Second',
    contributorDetails: serializeContributorDetails([
      {
        name: 'ada  birch',
        orcid: '0000-0002-1825-0097',
        roles: ['Software', 'Conceptualization'],
      },
      { name: 'Carl-Otto Dune', roles: ['Supervision'] },
      { name: 'Someone Else', email: 'x@example.org', roles: [] },
      { name: 'Nobody', roles: [] },
    ]),
  };

  it('adds the details to the author line by name', () => {
    expect(submissionAuthors(manuscript)).toEqual([
      expect.objectContaining({
        name: 'Ada Birch',
        orcid: '0000-0002-1825-0097',
        isCorresponding: true,
        affiliations: ['First'],
        roles: ['Conceptualization', 'Software'],
      }),
      expect.objectContaining({ name: 'Carl-Otto Dune', initials: 'C-OD' }),
      expect.objectContaining({ name: 'Anna Berg', roles: [] }),
    ]);
  });

  it('works for a paper with only an author line', () => {
    expect(
      submissionAuthors({ authorLine: 'Ada Birch; Carl Dune' }).map(
        ({ initials }) => initials,
      ),
    ).toEqual(['AB', 'CD']);
  });

  it('tells two authors with the same initials apart', () => {
    const initials = submissionAuthors(manuscript).map(
      (author) => author.initials,
    );
    expect(initials[0]).toBe('ABi');
    expect(initials[2]).toBe('ABe');
  });

  it('writes only what was ticked', () => {
    expect(contributionStatement(submissionAuthors(manuscript))).toBe(
      'ABi: conceptualization and software. C-OD: supervision.',
    );
    expect(
      contributionStatement(submissionAuthors({ authorLine: 'A B' })),
    ).toBe('');
  });

  it('keeps the details of a name that changed', () => {
    expect(
      unmatchedContributorDetails(manuscript).map(({ name }) => name),
    ).toEqual(['Someone Else']);
  });

  it('survives text that is not its own', () => {
    expect(parseContributorDetails('not json')).toEqual([]);
    expect(parseContributorDetails('{"a":1}')).toEqual([]);
    expect(serializeContributorDetails([])).toBe('');
  });

  it('checks the ORCID check digit', () => {
    expect(normalizeOrcid('https://orcid.org/0000-0002-1825-0097')).toBe(
      '0000-0002-1825-0097',
    );
    expect(normalizeOrcid('0000-0002-1694-233x')).toBe('0000-0002-1694-233X');
    expect(normalizeOrcid('0000-0002-1825-0098')).toBeUndefined();
    expect(normalizeOrcid('1234')).toBeUndefined();
  });

  it('keeps small words of a name in the initials', () => {
    expect(initialsOf('J. van der Berg')).toBe('JvdB');
  });
});

describe('research assets', () => {
  const references = [
    {
      id: 'one',
      citationKey: 'data2021',
      doi: 'https://doi.org/10.5281/Zenodo.1',
    },
  ];

  it('finds the reference by DOI', () => {
    const asset = parseResearchAssets(
      serializeResearchAssets([
        {
          id: 'a',
          kind: 'DATA',
          title: 'Hourly data',
          doi: '10.5281/zenodo.1',
        },
      ]),
    )[0];
    expect(referenceKeyOfAsset(asset, references)).toBe('data2021');
    expect(availabilityStatement([asset], references)).toBe(
      'Hourly data: https://doi.org/10.5281/zenodo.1 [@data2021].',
    );
  });

  it('says why data are not public', () => {
    expect(
      availabilityStatement(
        [
          {
            id: 'a',
            kind: 'DATA',
            title: 'Site data',
            accessNote: 'On request from the network',
          },
        ],
        [],
      ),
    ).toBe('Site data. On request from the network.');
  });

  it('reads a DOI out of a link and drops the full stop after it', () => {
    expect(normalizeDoi('See https://doi.org/10.5194/amt-1-2020.')).toBe(
      '10.5194/amt-1-2020',
    );
    expect(normalizeDoi('11.1/x')).toBeUndefined();
  });
});
