import { createStyleSpec } from '@blocknote/core';

const scriptStyle = <TType extends 'superscript' | 'subscript'>(
  type: TType,
  tagName: 'sup' | 'sub',
) =>
  createStyleSpec({ type, propSchema: 'boolean' } as const, {
    render: () => {
      const element = document.createElement(tagName);
      return { dom: element, contentDOM: element };
    },
    // Raised text pasted from Word or a web page keeps its place.
    parse: (element) =>
      element.tagName.toLowerCase() === tagName ? true : undefined,
  });

export const Superscript = scriptStyle('superscript', 'sup');
export const Subscript = scriptStyle('subscript', 'sub');
