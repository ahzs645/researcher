import {
  calculateArithmetic,
  namesInArithmetic,
  parseArithmetic,
} from '@/local-db/research/linked-data/valueArithmetic';

const calculate = (
  expression: string,
  numbers: Record<string, number> = {},
): number =>
  calculateArithmetic(parseArithmetic(expression), (name) => {
    if (!Object.hasOwn(numbers, name)) throw new Error(`no ${name}`);
    return numbers[name];
  });

describe('arithmetic', () => {
  it.each([
    ['1 + 2 * 3', 7],
    ['(1 + 2) * 3', 9],
    ['10 - 4 - 3', 3],
    ['24 / 4 / 2', 3],
    ['2 ^ 3 ^ 2', 512],
    ['-2 ^ 2', -4],
    ['2 ^ -1', 0.5],
    ['2 * -3', -6],
    ['--4', 4],
    ['1.5e3 + .5', 1500.5],
    ['sqrt(16) + abs(-2)', 6],
    ['max(1, 5, 3) - min(4, 2)', 3],
    ['log10(1000)', 3],
    ['5 \u2212 2 × 2', 1],
  ])('works out %s', (expression, expected) => {
    expect(calculate(expression)).toBeCloseTo(expected, 12);
  });

  it('uses the numbers of the paper', () => {
    const expression = '100 * (tau_new - tau_old) / tau_old';
    expect(calculate(expression, { tau_new: 2.2, tau_old: 2 })).toBeCloseTo(10);
    expect(namesInArithmetic(parseArithmetic(expression))).toEqual([
      'tau_new',
      'tau_old',
    ]);
  });

  it.each([
    ['', 'Write a calculation'],
    ['1 +', 'stops too early'],
    ['(1 + 2', 'missing at the end'],
    ['1 2', 'operator is missing'],
    ['2 tau', 'operator is missing'],
    ['a.b', 'cannot be read'],
    ['a[0]', 'cannot be read'],
    ['a = 1', 'cannot be read'],
    ['constructor(1)', 'not a function'],
    ['toString()', 'not a function'],
    ['alert(1)', 'not a function'],
    ['sqrt(1, 2)', 'one number'],
    [`${'('.repeat(60)}1${')'.repeat(60)}`, 'too many brackets'],
    ['1+'.repeat(300), 'up to 500'],
    ['`x`', 'cannot be read'],
  ])('refuses %s', (expression, message) => {
    expect(() => parseArithmetic(expression)).toThrow(message);
  });

  it('refuses a result that is not a number', () => {
    expect(() => calculate('1 / 0')).toThrow('divides by zero');
    expect(() => calculate('sqrt(-1)')).toThrow('no result');
    expect(() => calculate('10 ^ 999')).toThrow('no result');
  });
});
