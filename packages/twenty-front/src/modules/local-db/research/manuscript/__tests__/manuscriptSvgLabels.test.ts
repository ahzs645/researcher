import { withSeparateLabelParts } from '@/local-db/research/manuscript/manuscriptSvgLabels';

const LABEL =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 20"><text transform="translate(50 10)" font-size="8" text-anchor="middle">Mass (g/m<tspan dy="-3" font-size="6">3</tspan><tspan dy="3">)</tspan></text></svg>';

describe('withSeparateLabelParts', () => {
  const prototype = SVGElement.prototype as unknown as Record<string, unknown>;
  afterEach(() => {
    delete prototype.getStartPositionOfChar;
  });

  it('gives each part of a label the position the browser measured', () => {
    prototype.getStartPositionOfChar = (index: number) => ({
      x: index * 5 - 25,
      y: index === 9 ? -3 : 0,
    });
    const root = new DOMParser().parseFromString(
      withSeparateLabelParts(LABEL),
      'image/svg+xml',
    );
    expect(
      [...root.querySelectorAll('text')].map((part) => [
        part.textContent,
        part.getAttribute('x'),
        part.getAttribute('y'),
        part.getAttribute('font-size'),
        part.getAttribute('text-anchor'),
      ]),
    ).toEqual([
      ['Mass (g/m', '-25.00', '0.00', '8', 'start'],
      ['3', '20.00', '-3.00', '6', 'start'],
      [')', '25.00', '0.00', '8', 'start'],
    ]);
    expect(root.querySelector('tspan')).toBeNull();
    expect(document.body.childElementCount).toBe(0);
  });

  it('leaves artwork alone where text cannot be measured', () => {
    expect(withSeparateLabelParts(LABEL)).toBe(LABEL);
    expect(document.body.childElementCount).toBe(0);
  });
});
