import { resolveCrossReferences } from '@/local-db/research/manuscript/manuscriptCrossReference';
import { numberAssets } from '@/local-db/research/manuscript/manuscriptNumbering';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';

const equations = [
  { id: 'a', refKey: 'eq-a', assetKind: 'EQUATION', placement: 'MAIN' },
  { id: 'b', refKey: 'eq-b', assetKind: 'EQUATION', placement: 'MAIN' },
  { id: 'c', refKey: 'eq-c', assetKind: 'EQUATION', placement: 'SUPPLEMENT' },
];
const resolve = (text: string, style: JournalStyle) =>
  resolveCrossReferences(
    text,
    numberAssets(
      equations.map((equation, orderIndex) => ({ ...equation, orderIndex })),
      style,
    ),
  ).text;

describe('references to equations', () => {
  const COPERNICUS = { profileKey: 'copernicus-publications' };

  it.each([
    ['This gives [#eq-a] and [#eq-c].', 'This gives Eq. (1) and Eq. (S1).'],
    ['It fits. [#eq-b] shows it.', 'It fits. Equation (2) shows it.'],
    ['From Eq. [#eq-a] it follows.', 'From Eq. (1) it follows.'],
    ['Eqs. [#eq-a], [#eq-b] and [#eq-c]', 'Eqs. (1), (2) and (S1)'],
    ['Use equation [#eq-b].', 'Use equation (2).'],
  ])('%j', (text, printed) => {
    expect(resolve(text, COPERNICUS)).toBe(printed);
  });

  it('stay as they were for other journals', () => {
    expect(resolve('This gives [#eq-a].', {})).toBe('This gives (1).');
  });
});
