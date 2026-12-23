import { COPERNICUS_PACKAGE } from '@/local-db/research/submission/copernicusPackage';
import { journalPackageOf } from '@/local-db/research/submission/journalPackage';

describe('journalPackageOf', () => {
  it('gives the built-in package to a template made before packages existed', () => {
    expect(journalPackageOf({ profileKey: 'copernicus-publications' })).toBe(
      COPERNICUS_PACKAGE,
    );
  });

  it('reads a name or a definition of its own', () => {
    expect(
      journalPackageOf({ submissionPackage: 'copernicus-publications' }),
    ).toBe(COPERNICUS_PACKAGE);
    expect(
      journalPackageOf({
        profileKey: 'copernicus-publications',
        submissionPackage: JSON.stringify({
          stages: [{ id: 'ACCEPTED', label: 'Accepted', files: [] }],
        }),
      })?.stages,
    ).toHaveLength(1);
  });

  it('leaves other journals with the general package', () => {
    expect(journalPackageOf({ profileKey: 'elsevier' })).toBeNull();
    expect(journalPackageOf({})).toBeNull();
    expect(
      journalPackageOf({
        profileKey: 'copernicus-publications',
        submissionPackage: 'general',
      }),
    ).toBeNull();
  });
});
