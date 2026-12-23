// Gives every piece of a label its own position, for readers that lay out SVG
// text poorly.
//
// "µg/m³" with a raised 3 is one centred text in three parts. A browser sets
// each part where the one before it ends; LibreOffice, and possibly Word, gets
// that wrong and lets them touch. So the parts are measured here, where the
// text layout can be trusted, and written out as separate texts.

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const separateParts = (label: SVGTextElement): SVGTextElement[] => {
  const parts: SVGTextElement[] = [];
  let index = 0;
  const walk = (parent: Element) => {
    for (const node of parent.childNodes) {
      if (node instanceof Element) {
        walk(node);
        continue;
      }
      const text = node.textContent ?? '';
      const visible = text.trim();
      if (visible.length > 0) {
        const start = label.getStartPositionOfChar(index + text.search(/\S/));
        const part = document.createElementNS(SVG_NAMESPACE, 'text');
        for (const source of parent === label ? [label] : [label, parent]) {
          for (const { name, value } of source.attributes) {
            if (name !== 'dx' && name !== 'dy') part.setAttribute(name, value);
          }
        }
        part.setAttribute('x', start.x.toFixed(2));
        part.setAttribute('y', start.y.toFixed(2));
        part.setAttribute('text-anchor', 'start');
        part.textContent = visible;
        parts.push(part);
      }
      index += text.length;
    }
  };
  walk(label);
  return parts;
};

// Returns the artwork unchanged off-browser, or if it cannot be measured.
export const withSeparateLabelParts = (svg: string): string => {
  if (typeof document === 'undefined' || !svg.includes('<tspan')) return svg;
  const root = new DOMParser().parseFromString(
    svg,
    'image/svg+xml',
  ).documentElement;
  // Text is only measured while it is part of the page.
  const stage = document.createElement('div');
  stage.setAttribute('aria-hidden', 'true');
  stage.style.cssText =
    'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none';
  stage.append(document.importNode(root, true));
  document.body.append(stage);
  try {
    for (const label of stage.querySelectorAll('text')) {
      if (label.querySelector('tspan') !== null) {
        label.replaceWith(...separateParts(label));
      }
    }
    return new XMLSerializer().serializeToString(
      stage.firstElementChild as Element,
    );
  } catch {
    return svg;
  } finally {
    stage.remove();
  }
};
