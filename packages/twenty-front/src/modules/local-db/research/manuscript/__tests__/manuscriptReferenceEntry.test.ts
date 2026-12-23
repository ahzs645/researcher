import { parseReferenceEntry } from '@/local-db/research/manuscript/manuscriptReferenceEntry';

const people = [
  { family: 'Hart', given: 'T. C.' },
  { family: 'van Houten', given: 'A.' },
  { family: 'Lee', given: 'P.-H.' },
];
const article = {
  authors: people,
  title: 'Dust, soot and haze',
  year: 1999,
  containerTitle: 'Aerosol Science and Technology',
  volume: '30',
  pages: '101–110',
  doi: '10.1234/example.1999.30',
};

describe('parseReferenceEntry', () => {
  it('reads an entry as Copernicus prints it', () => {
    expect(
      parseReferenceEntry(
        'Hart, T. C., van Houten, A., and Lee, P.-H.: Dust, soot and haze, Aerosol Science and Technology, 30, 101–110, https://doi.org/10.1234/example.1999.30, 1999.',
      ),
    ).toEqual(article);
  });

  it('reads an entry as Elsevier and APA print it', () => {
    expect(
      parseReferenceEntry(
        'Hart, T. C., van Houten, A., Lee, P.-H., 1999. Dust, soot and haze. Aerosol Science and Technology 30, 101–110. https://doi.org/10.1234/example.1999.30',
      ),
    ).toEqual(article);
    expect(
      parseReferenceEntry(
        'Hart, T. C., van Houten, A., & Lee, P.-H. (1999). Dust, soot and haze. Aerosol Science and Technology, 30(6), 101–110. https://doi.org/10.1234/example.1999.30',
      ),
    ).toEqual({ ...article, issue: '6' });
  });

  it('takes only the first author where the names are not clear', () => {
    expect(
      parseReferenceEntry(
        'Mendell, M. J.; et al. Classroom ventilation. Indoor Air 2013, 23, 515-528.',
      ),
    ).toMatchObject({ authors: [{ family: 'Mendell' }], year: 2013 });
  });
});
