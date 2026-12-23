import {
  BuilderElement,
  createMathAccentCharacter,
  createMathBase,
  createMathNAryProperties,
  createMathSubScriptElement,
  createMathSuperScriptElement,
  Math as DocxMath,
  MathFraction,
  MathRadical,
  MathRun,
  MathSubScript,
  MathSubSuperScript,
  MathSuperScript,
  type MathComponent,
} from 'docx';

import {
  isItalicMathText,
  parseLatexMath,
  type LatexMathNode,
  type LatexMathStyle,
} from './manuscriptLatexMath';
import { COMMAND_TEXT } from './manuscriptMathGlyphs';

// LaTeX → Word's own equation format (OMML), so an equation stays editable.

// Re-exported for the existing callers that reach for it here.
export { COMMAND_TEXT };

const element = (
  name: string,
  children: MathComponent[],
  value?: string,
): MathComponent =>
  new BuilderElement({
    name,
    ...(value === undefined
      ? {}
      : { attributes: { value: { key: 'm:val', value } } }),
    children,
  }) as unknown as MathComponent;

// Word slants every letter in an equation unless the run says otherwise; `p`
// is its name for upright.
const RUN_STYLE: Partial<Record<LatexMathStyle, string>> = {
  bold: 'b',
  boldItalic: 'bi',
  upright: 'p',
};

const styledRun = (value: string, style: LatexMathStyle): MathComponent => {
  const run = new MathRun(value);
  const needsUpright =
    style === 'normal' &&
    !isItalicMathText(value, style) &&
    /\p{L}/u.test(value);
  const runStyle = needsUpright ? 'p' : RUN_STYLE[style];
  if (runStyle === undefined || (runStyle === 'p' && !/\p{L}/u.test(value))) {
    return run;
  }
  // The property element has to come before the text it describes.
  (run as unknown as { root: unknown[] }).root.unshift(
    element('m:rPr', [element('m:sty', [], runStyle)]),
  );
  return run;
};

const writeNodes = (nodes: LatexMathNode[]): MathComponent[] => {
  const components: MathComponent[] = [];
  let pending: { text: string; style: LatexMathStyle } | undefined;
  const flush = () => {
    if (pending === undefined) return;
    components.push(styledRun(pending.text, pending.style));
    pending = undefined;
  };
  for (const node of nodes) {
    // "abs" in \mathrm{abs} is one word, so it is one run.
    if (node.kind === 'text' && node.style !== 'normal') {
      if (pending !== undefined && pending.style === node.style) {
        pending.text += node.text;
      } else {
        flush();
        pending = { text: node.text, style: node.style };
      }
      continue;
    }
    flush();
    components.push(...writeNode(node));
  }
  flush();
  return components;
};

const writeNode = (node: LatexMathNode): MathComponent[] => {
  switch (node.kind) {
    case 'text':
      return [styledRun(node.text, node.style)];
    case 'space':
      return [new MathRun(node.text)];
    case 'fraction': {
      const numerator = writeNodes(node.numerator);
      const denominator = writeNodes(node.denominator);
      return [
        node.bar
          ? new MathFraction({ numerator, denominator })
          : element('m:f', [
              element('m:fPr', [element('m:type', [], 'noBar')]),
              element('m:num', numerator),
              element('m:den', denominator),
            ]),
      ];
    }
    case 'radical':
      return [
        new MathRadical({
          children: writeNodes(node.body),
          ...(node.degree === undefined
            ? {}
            : { degree: writeNodes(node.degree) }),
        }),
      ];
    case 'script': {
      const children = writeNodes(node.base);
      const subScript =
        node.sub === undefined ? undefined : writeNodes(node.sub);
      const superScript =
        node.sup === undefined ? undefined : writeNodes(node.sup);
      if (subScript !== undefined && superScript !== undefined) {
        return [new MathSubSuperScript({ children, subScript, superScript })];
      }
      if (subScript !== undefined) {
        return [new MathSubScript({ children, subScript })];
      }
      return superScript === undefined
        ? children
        : [new MathSuperScript({ children, superScript })];
    }
    case 'nary': {
      const body = writeNodes(node.body);
      return [
        new BuilderElement({
          name: 'm:nary',
          // Keep both slots even when hidden. Readers such as LibreOffice
          // otherwise consume the operand as the missing upper-limit slot.
          children: [
            createMathNAryProperties({
              accent: node.symbol,
              hasSubScript: node.sub !== undefined,
              hasSuperScript: node.sup !== undefined,
            }),
            createMathSubScriptElement({
              children: writeNodes(node.sub ?? []),
            }),
            createMathSuperScriptElement({
              children: writeNodes(node.sup ?? []),
            }),
            createMathBase({
              children: body.length > 0 ? body : [new MathRun('')],
            }),
          ],
        }) as unknown as MathComponent,
      ];
    }
    case 'accent':
      // Native accents bind to the whole base; separate combining-mark runs
      // leave dotted placeholders and put scripts on the accent instead.
      return [
        new BuilderElement({
          name: 'm:acc',
          children: [
            new BuilderElement({
              name: 'm:accPr',
              children: [createMathAccentCharacter({ accent: node.accent })],
            }),
            createMathBase({ children: writeNodes(node.body) }),
          ],
        }) as unknown as MathComponent,
      ];
    case 'delimited':
      return [
        element('m:d', [
          element('m:dPr', [
            element('m:begChr', [], node.open),
            element('m:endChr', [], node.close),
          ]),
          element('m:e', writeNodes(node.body)),
        ]),
      ];
    case 'limit': {
      const lower =
        node.under === undefined
          ? writeNodes(node.base)
          : [
              element('m:limLow', [
                element('m:e', writeNodes(node.base)),
                element('m:lim', writeNodes(node.under)),
              ]),
            ];
      return node.over === undefined
        ? lower
        : [
            element('m:limUpp', [
              element('m:e', lower),
              element('m:lim', writeNodes(node.over)),
            ]),
          ];
    }
    case 'rows': {
      const columns = Math.max(...node.rows.map((row) => row.length));
      return [
        element('m:m', [
          element('m:mPr', [
            element('m:mcs', [
              element('m:mc', [
                element('m:mcPr', [
                  element('m:count', [], String(columns)),
                  element('m:mcJc', [], columns > 1 ? 'left' : 'center'),
                ]),
              ]),
            ]),
          ]),
          ...node.rows.map((row) =>
            element(
              'm:mr',
              Array.from({ length: columns }, (_, column) =>
                element('m:e', writeNodes(row[column] ?? [])),
              ),
            ),
          ),
        ]),
      ];
    }
  }
};

export const latexToMathComponents = (latex: string): MathComponent[] =>
  writeNodes(parseLatexMath(latex));

export const latexToDocxMath = (latex: string): DocxMath =>
  new DocxMath({ children: latexToMathComponents(latex) });
