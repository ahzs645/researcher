import {
  inlineMarkupToPlainText,
  latexToInlineRuns,
  manuscriptInlineSegments,
  markInlineText,
} from '@/local-db/research/manuscript/manuscriptInlineMath';

const segments = (value: string) =>
  manuscriptInlineSegments(markInlineText(value));

const mathIn = (value: string) =>
  segments(value).flatMap((segment) =>
    segment.kind === 'math' ? [segment.latex] : [],
  );

describe('inline maths in manuscript text', () => {
  it('separates maths from the words around it', () => {
    expect(segments('Loading $\\tau_\\infty$ rises')).toEqual([
      { kind: 'text', text: 'Loading ', position: 'BASELINE' },
      { kind: 'math', latex: '\\tau_\\infty' },
      { kind: 'text', text: ' rises', position: 'BASELINE' },
    ]);
  });

  it.each([
    'It costs $5 and $10 per filter.',
    'Between $5–$10 each.',
    'A budget of $1,200 for filters, and $300 more.',
    'Priced at $20 (or CA$) in the shop.',
    'We paid $30 for the pump and US$ prices apply.',
    'An escaped \\$x\\$ stays text.',
  ])('leaves money alone: %s', (value) => {
    expect(mathIn(value)).toEqual([]);
    expect(inlineMarkupToPlainText(markInlineText(value))).toBe(
      value.replaceAll('\\$', '$'),
    );
  });

  it('still reads maths after a price and maths that starts with a digit', () => {
    expect(mathIn('It costs $5 and $x_i$ varies')).toEqual(['x_i']);
    expect(mathIn('A slope of $3.2 \\pm 0.1$ and $2$ sites')).toEqual([
      '3.2 \\pm 0.1',
      '2',
    ]);
  });

  it('reads sup and sub tags as raised and lowered text', () => {
    expect(segments('m<sup>−2</sup> and PM<sub>2.5</sub>')).toEqual([
      { kind: 'text', text: 'm', position: 'BASELINE' },
      { kind: 'text', text: '−2', position: 'SUPERSCRIPT' },
      { kind: 'text', text: ' and PM', position: 'BASELINE' },
      { kind: 'text', text: '2.5', position: 'SUBSCRIPT' },
    ]);
  });
});

describe('maths as runs of text', () => {
  const line = (latex: string) =>
    latexToInlineRuns(latex)
      .map((run) =>
        run.position === 'SUBSCRIPT'
          ? `_{${run.text}}`
          : run.position === 'SUPERSCRIPT'
            ? `^{${run.text}}`
            : run.text,
      )
      .join('')
      .replaceAll('}^{', '')
      .replaceAll('\u00a0', ' ');

  it('slants variables and lowers subscripts', () => {
    expect(latexToInlineRuns('\\tau_\\infty')).toEqual([
      { text: 'τ', italic: true, bold: false, position: 'BASELINE' },
      { text: '∞', italic: false, bold: false, position: 'SUBSCRIPT' },
    ]);
    expect(latexToInlineRuns('b_{\\mathrm{abs}}')).toEqual([
      { text: 'b', italic: true, bold: false, position: 'BASELINE' },
      { text: 'abs', italic: false, bold: false, position: 'SUBSCRIPT' },
    ]);
  });

  it('spaces operators as LaTeX does', () => {
    expect(line('\\tau=1.5')).toBe('τ = 1.5');
    expect(line('x^2 + y')).toBe('x^{2} + y');
    expect(line('-1')).toBe('−1');
    expect(line('10^{-6}')).toBe('10^{−6}');
  });

  it('writes fractions and brackets on one line', () => {
    expect(line('\\frac{a+b}{c}')).toBe('(a + b)/c');
    expect(line('\\left(1-e^{-\\tau}\\right)')).toBe('(1 − e^{−τ})');
    expect(line('\\sqrt{x}')).toBe('√x');
  });

  it('never prints a backslash', () => {
    for (const latex of [
      '\\tau_{\\infty}',
      '\\exp(-\\tau)',
      '\\mathrm{EC}\\,\\mu g',
      '\\begin{cases} a & b \\\\ c & d \\end{cases}',
    ]) {
      expect(line(latex)).not.toMatch(/[\\{}]{2}|\\/);
    }
  });
});
