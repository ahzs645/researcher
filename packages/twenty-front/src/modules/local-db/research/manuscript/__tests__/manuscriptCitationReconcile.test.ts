import { parseMarkdownDocument } from '@/local-db/research/manuscript/manuscriptDocImport';
import {
  detectCitationStyle,
  parseReferenceList,
  reconcileImportedCitations,
} from '@/local-db/research/manuscript/manuscriptCitationReconcile';
import { formatReferenceEntry } from '@/local-db/research/manuscript/manuscriptCitations';

describe('detectCitationStyle', () => {
  it('distinguishes numeric from author-date bodies', () => {
    expect(detectCitationStyle('as shown [1] and [2,3]')).toBe('numeric');
    expect(detectCitationStyle('as shown (Smith, 2020)')).toBe('author-date');
    expect(detectCitationStyle('no citations here')).toBe('none');
  });
});

describe('parseReferenceList', () => {
  it('parses a numbered list into drafts with keys, year and DOI', () => {
    const entries = parseReferenceList(
      [
        '1. Mendell, M. J.; et al. Classroom ventilation. Indoor Air 2013, 23, 515-528. doi:10.1111/ina.12042',
        '2. Fuzzi, S.; et al. Particulate matter. Atmos. Chem. Phys. 2015, 15, 8217-8299.',
      ].join('\n'),
    );
    expect(entries.map((e) => e.index)).toEqual([1, 2]);
    expect(entries.map((e) => e.draft.citationKey)).toEqual([
      'mendell2013',
      'fuzzi2015',
    ]);
    expect(entries[0].draft.doi).toBe('10.1111/ina.12042');
    expect(entries[0].draft.year).toBe(2013);
    expect(entries[0].draft.cslJson).toContain('researcher:rawReference');
    expect(entries[0].draft.cslJson).toContain('"researcher:referenceIndex":1');
    expect(
      formatReferenceEntry(
        { id: 'imported-reference', ...entries[0].draft },
        undefined,
        'AUTHOR_DATE',
      ),
    ).toBe(
      'Mendell, M. J.; et al. Classroom ventilation. Indoor Air 2013, 23, 515-528. doi:10.1111/ina.12042',
    );
    // The raw entry is preserved so an imperfect parse is never lossy.
    expect(entries[0].draft.notes).toContain('Indoor Air');
  });

  it.each([
    [
      'Lee, L. and Roe, B.: Dust, a review, Atmospheric Measurement Techniques, 8, 1950–1962, https://doi.org/10.5194/amt-8-1950-2015, 2015.',
      2015,
      'Dust, a review',
    ],
    ['Lee L, Roe B. Dust. J Aerosol Sci. 2015;8:1950-62.', 2015, undefined],
    [
      'Lee, L., & Roe, B. (2015). Dust since 1998. Aerosol Science, 8, 1950–1962.',
      2015,
      'Dust since 1998',
    ],
    ['Lee, L.: Dust, J. Aerosol Sci., 12, 1950, 2015b.', 2015, 'Dust'],
  ])('finds the year and not a page in %s', (raw, year, title) => {
    const [{ draft }] = parseReferenceList(raw);

    expect(draft.year).toBe(year);
    expect(draft.citationKey).toBe('lee2015');
    if (title !== undefined) expect(draft.name).toBe(title);
  });

  it.each([
    ['S0021-9999(03)00100-8, 2003.', 'S0021-9999(03)00100-8'],
    [
      '1520-0469(1998)055<0100:ABCDEF>2.0.CO;2, 1998.',
      '1520-0469(1998)055<0100:ABCDEF>2.0.CO;2',
    ],
    ['ina.12042). Cited 2013.', 'ina.12042'],
    ['ina.12042; 2013.', 'ina.12042'],
  ])('reads the whole DOI of 10.1016/%s', (ending, doi) => {
    const [{ draft }] = parseReferenceList(
      `Lee, L.: Dust (https://doi.org/10.1016/${ending}`,
    );

    expect(draft.doi).toBe(`10.1016/${doi}`);
  });

  it('preserves institutional and web references that do not state a year', () => {
    const entries = parseReferenceList(
      'U.S. Environmental Protection Agency. Positive Matrix Factorization model. https://www.epa.gov/air-research',
    );

    expect(entries).toHaveLength(1);
    expect(entries[0].draft.year).toBeNull();
    expect(entries[0].draft.notes).toContain('Environmental Protection Agency');
  });
});

const section = (name: string, sectionType: string, content: string) => ({
  name,
  sectionType,
  placement: 'MAIN',
  content,
  orderIndex: 0,
  level: 1,
  wordCount: 0,
  includeInExport: true,
});

describe('reconcileImportedCitations', () => {
  it('relinks numeric [n], [n,m] and [n-m] to [@key]', () => {
    const doc = parseMarkdownDocument(
      [
        '## Introduction',
        'Attendance drops [1]. Ventilation helps [1,2]. Range [1-2].',
        '## References',
        '1. Mendell, M. J. Indoor Air 2013, 23, 515-528.',
        '2. Fuzzi, S. Atmos Chem Phys 2015, 15, 8217-8299.',
      ].join('\n'),
    );
    const result = reconcileImportedCitations(doc.sections);
    expect(result.style).toBe('numeric');
    expect(result.references).toHaveLength(2);
    const intro = result.sections.find((s) => s.sectionType === 'INTRODUCTION');
    expect(intro?.content).toContain('[@mendell2013]');
    expect(intro?.content).toContain('[@mendell2013; @fuzzi2015]');
    expect(result.linkedCount).toBeGreaterThanOrEqual(4);
  });

  it('relinks author-date (Author et al., Year), including grouped cites', () => {
    const doc = parseMarkdownDocument(
      [
        '## Introduction',
        'Helps (Mendell et al., 2013). Both (Mendell et al., 2013; Fuzzi et al., 2015).',
        '## References',
        'Mendell, M. J. (2013). Classroom ventilation. Indoor Air, 23, 515-528.',
        'Fuzzi, S. (2015). Particulate matter. Atmos Chem Phys, 15, 8217-8299.',
      ].join('\n'),
    );
    const result = reconcileImportedCitations(doc.sections);
    expect(result.style).toBe('author-date');
    const intro = result.sections.find((s) => s.sectionType === 'INTRODUCTION');
    expect(intro?.content).toContain('[@mendell2013]');
    expect(intro?.content).toContain('[@mendell2013; @fuzzi2015]');
  });

  it('relinks names with two parts, pairs, and names in the sentence', () => {
    const result = reconcileImportedCitations([
      section(
        'Introduction',
        'INTRODUCTION',
        'Known (Garcia Lopez et al., 2010; Novak and Kaya, 2006). Green et al. (2025) and Andrés (2020) agree. In 2010 (and later) it was not.',
      ),
      section(
        'References',
        'REFERENCES',
        [
          'Garcia Lopez, M., Fischer, E.: Corrections, Atmos. Meas. Tech., 3, 457–474, 2010.',
          'Andrés, M.: Soot, Aerosol Sci. Tech., 54, 1, 2020.',
          'Novak, S. P. and Kaya, D. H.: Porosity, Astrophys. J., 648, 565, 2006.',
          'Green, W. H., Moss, K.: Screens, Atmos. Meas. Tech., 18, 1, 2025.',
        ].join('\n'),
      ),
    ]);

    expect(result.sections[0].content).toBe(
      'Known [@garcialopez2010; @novak2006]. Green et al. [-@green2025] and Andrés [-@andrs2020] agree. In 2010 (and later) it was not.',
    );
    expect(result.linkedCount).toBe(4);
  });

  it('links every year of one group of authors', () => {
    const result = reconcileImportedCitations([
      section(
        'Introduction',
        'INTRODUCTION',
        'Record (Baker et al., 2015, 2016; Lee, 2020a, b). Not (Baker et al., 2015, 2019).',
      ),
      section(
        'References',
        'REFERENCES',
        'Baker, G., Lee, B.: Network, 2015.\nBaker, G., Roe, C.: Composition, 2016.\nLee, L.: Dust, 2020a.\nLee, L.: Soot, 2020b.',
      ),
    ]);

    expect(result.sections[0].content).toBe(
      'Record [@baker2015; @baker2016; @lee2020; @lee2020a]. Not (Baker et al., 2015, 2019).',
    );
  });

  it('leaves a citation alone when two entries fit it equally well', () => {
    const content = 'Both (Green et al., 2025). One (Green et al., 2025b).';
    const result = reconcileImportedCitations([
      section('Introduction', 'INTRODUCTION', content),
      section(
        'References',
        'REFERENCES',
        'Green, W. H., Lee, A.: Screens, 2025a.\nGreen, W. H., Roe, B.: Grids, 2025b.',
      ),
    ]);

    expect(result.sections[0].content).toBe(
      'Both (Green et al., 2025). One [@green2025a].',
    );
  });

  it('is a no-op when there is no References section', () => {
    const doc = parseMarkdownDocument('## Intro\nText with [1].');
    const result = reconcileImportedCitations(doc.sections);
    expect(result.references).toHaveLength(0);
    expect(result.style).toBe('none');
    expect(result.sections).toEqual(doc.sections);
  });
});
