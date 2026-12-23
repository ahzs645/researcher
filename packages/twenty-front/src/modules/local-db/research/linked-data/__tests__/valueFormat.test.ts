import {
  formatInterval,
  formatNumber,
  toMathText,
  type ValueFormat,
} from '@/local-db/research/linked-data/valueFormat';

const significant = (digits: number): ValueFormat => ({
  rounding: 'SIGNIFICANT',
  digits,
});
const decimals = (digits: number): ValueFormat => ({
  rounding: 'DECIMALS',
  digits,
});

describe('formatNumber', () => {
  it.each<[number, ValueFormat, string]>([
    [2.2517, decimals(2), '2.25'],
    [-0.4, decimals(1), '\u22120.4'],
    [-0.04, decimals(1), '0.0'],
    [9.96, significant(2), '10'],
    [0.0012345, significant(3), '0.00123'],
    [123456, significant(2), '120000'],
    [1.5, significant(4), '1.500'],
    [0, significant(3), '0.00'],
    [0.1 + 0.2, { rounding: 'PLAIN' }, '0.3'],
    [1234567.891, { ...decimals(1), thousands: 'COMMA' }, '1,234,567.9'],
    [999, { rounding: 'PLAIN', thousands: 'COMMA' }, '999'],
    [-1234, { rounding: 'PLAIN', thousands: 'SPACE' }, '\u22121\u202F234'],
    [0.1234, { ...decimals(1), percent: true }, '12.3%'],
    [1.5e-9, { rounding: 'PLAIN' }, '1.5 × 10<sup>\u22129</sup>'],
  ])('prints %d', (value, format, expected) => {
    expect(formatNumber(value, format)).toBe(expected);
  });

  it('prints an interval in words, so no dash reads as a minus', () => {
    expect(formatInterval([-1.2, 3.404], decimals(2))).toBe(
      '\u22121.20 to 3.40',
    );
  });
});

describe('toMathText', () => {
  it('writes what LaTeX would misread', () => {
    expect(toMathText('\u22121,234.5%')).toBe('-1{,}234.5\\%');
    expect(toMathText('1.5 × 10<sup>\u22129</sup>')).toBe(
      '1.5 \\times 10^{-9}',
    );
    expect(toMathText('\u22121.2 to 2.7')).toBe('-1.2 \\text{ to } 2.7');
  });
});
