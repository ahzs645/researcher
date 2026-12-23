import { cloneElement, isValidElement, type ReactNode } from 'react';

// Keeps a heading, or the caption above a table, on the page of what follows.
//
// react-pdf moves an element to the next page when less than its
// `minPresenceAhead` points of what follows would fit below it.

type PdfBlock = { id: string; type: string; props?: object };

const isTableCaption = ({ props = {} }: PdfBlock): boolean =>
  'textColor' in props && props.textColor === 'table-caption';

type Heights = {
  // Points one heading takes, and two lines of body text.
  heading: number;
  twoLines: number;
  // Points up to the first page break inside each table, by block id.
  firstTableGroups: ReadonlyMap<string, number>;
};

// The most a caption may ask for: it has to fit on the page with its table.
const MOST_AHEAD = 500;

export const pointsToKeepAhead = (
  blocks: PdfBlock[],
  { heading, twoLines, firstTableGroups }: Heights,
): Map<string, number> => {
  const points = new Map<string, number>();
  // From the end, so a heading knows what the heading below it asks for.
  for (let index = blocks.length - 2; index >= 0; index -= 1) {
    const block = blocks[index];
    const next = blocks[index + 1];
    if (block.type === 'heading') {
      points.set(
        block.id,
        next.type === 'heading'
          ? heading + (points.get(next.id) ?? 0)
          : twoLines,
      );
    } else if (isTableCaption(block) && next.type === 'table') {
      points.set(
        block.id,
        Math.min(MOST_AHEAD, firstTableGroups.get(next.id) ?? 0),
      );
    }
  }
  return points;
};

// `node` is what BlockNote makes of a block: a fragment keyed by the block's
// id, holding the block's box and then the box of its nested blocks.
export const withPointsAhead = (
  node: ReactNode,
  points: ReadonlyMap<string, number>,
): ReactNode => {
  if (!isValidElement<{ children?: ReactNode }>(node)) return node;
  const minPresenceAhead = points.get(String(node.key));
  if (minPresenceAhead === undefined) return node;
  const [box, ...nested] = [node.props.children].flat();
  return isValidElement<{ minPresenceAhead?: number; wrap?: boolean }>(box)
    ? cloneElement(
        node,
        {},
        // Half a box left on the page would count as enough.
        cloneElement(box, { minPresenceAhead, wrap: false }),
        ...nested,
      )
    : node;
};
