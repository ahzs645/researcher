import { hasInvalidLatex } from '@/local-db/research/import-wizard/utils/importedEquation';

describe('hasInvalidLatex', () => {
  it('accepts a numbered equation and reports a broken one', () => {
    expect(hasInvalidLatex('$$\\tau = L \\tag{3}$$')).toBe(false);
    expect(hasInvalidLatex('$$\\frac{1$$')).toBe(true);
  });
});
