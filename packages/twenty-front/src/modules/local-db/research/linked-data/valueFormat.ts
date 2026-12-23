// How a number is printed in the text.

export const THOUSANDS_SEPARATORS = ['NONE', 'COMMA', 'SPACE'] as const;
export type ThousandsSeparator = (typeof THOUSANDS_SEPARATORS)[number];

export type ValueFormat = {
  // PLAIN prints the number as it is, without the noise of binary arithmetic.
  rounding: 'PLAIN' | 'DECIMALS' | 'SIGNIFICANT';
  digits?: number;
  thousands?: ThousandsSeparator;
  // Multiplied by 100, with a percent sign.
  percent?: boolean;
};

export const PLAIN_FORMAT: ValueFormat = { rounding: 'PLAIN' };
export const MOST_DIGITS = 15;

export const REAL_MINUS = '\u2212';
const THIN_SPACE = '\u202F';

const roundSignificant = (value: number, digits: number): string => {
  if (value === 0) return (0).toFixed(digits - 1);
  // Read back after rounding: 9.96 to two digits is 10, not 10.0.
  const exponent = Number(value.toExponential(digits - 1).split('e')[1]);
  return Number(value.toPrecision(digits)).toFixed(
    Math.min(100, Math.max(0, digits - 1 - exponent)),
  );
};

const plainText = (value: number): string => {
  const text = String(Number(value.toPrecision(12)));
  if (!text.includes('e')) return text;
  const [factor, exponent] = text.split('e');
  const superscript = String(Number(exponent)).replace('-', REAL_MINUS);
  return `${factor} × 10<sup>${superscript}</sup>`;
};

const digitsWithin = (format: ValueFormat): number =>
  Math.min(
    MOST_DIGITS,
    Math.max(
      format.rounding === 'SIGNIFICANT' ? 1 : 0,
      Math.round(format.digits ?? (format.rounding === 'SIGNIFICANT' ? 3 : 2)),
    ),
  );

export const formatNumber = (
  value: number,
  format: ValueFormat = PLAIN_FORMAT,
): string => {
  const scaled = format.percent === true ? value * 100 : value;
  const rounded =
    format.rounding === 'DECIMALS'
      ? scaled.toFixed(digitsWithin(format))
      : format.rounding === 'SIGNIFICANT'
        ? roundSignificant(scaled, digitsWithin(format))
        : plainText(scaled);
  // -0.04 to one decimal is 0.0, never -0.0.
  const isNegative = rounded.startsWith('-') && /[1-9]/.test(rounded);
  const unsigned = rounded.replace(/^-/, '');
  const separator =
    format.thousands === 'COMMA'
      ? ','
      : format.thousands === 'SPACE'
        ? THIN_SPACE
        : '';
  const grouped =
    separator === ''
      ? unsigned
      : unsigned.replace(/^\d+/, (whole) =>
          whole.replace(/\B(?=(\d{3})+$)/g, separator),
        );
  return `${isNegative ? REAL_MINUS : ''}${grouped}${format.percent === true ? '%' : ''}`;
};

// "1.20 to 3.40": a dash between two numbers can be read as a minus sign.
export const formatInterval = (
  [low, high]: readonly [number, number],
  format: ValueFormat = PLAIN_FORMAT,
): string => `${formatNumber(low, format)} to ${formatNumber(high, format)}`;

// The same text inside a formula, where a comma would get a space after it and
// a percent sign would start a comment.
export const toMathText = (text: string): string =>
  text
    .replaceAll(REAL_MINUS, '-')
    .replaceAll(THIN_SPACE, '\\,')
    .replace(/(\d),(?=\d{3})/g, '$1{,}')
    .replace(/(?<!\\)%/g, '\\%')
    .replace(/ × 10<sup>(-?\d+)<\/sup>/g, ' \\times 10^{$1}')
    .replace(/(\d) to (?=-?\d)/g, '$1 \\text{ to } ');
