import { HIDDEN, isHiddenLine, withoutHidden } from './hiddenText';
import { type SourceBlockKind } from './wordReviewTypes';

// A section's Markdown cut into the pieces that print as one paragraph each.
// What does not print has been blanked out before: see hideText.
export type SourceBlock = {
  kind: SourceBlockKind;
  // The whole block, its `- ` or `## ` included.
  start: number;
  end: number;
  // The part that prints as text.
  textStart: number;
  cell?: { row: number; column: number };
};

export type SourceSegment = {
  // Blocks between two placed figures or tables.
  blocks: SourceBlock[];
  // The asset placed after them, if any.
  assetKey?: string;
};

const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;
const HEADING = /^[ \t]{0,3}#{1,6}[ \t]+/;
const LIST_ITEM = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/;
const QUOTE = /^[ \t]{0,3}(?:>[ \t]?)+/;
const RULE = /^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const TABLE_ROW = /^[ \t]*\|.*\|[ \t]*$/;
const TABLE_SEPARATOR = /^\|?[\s:|-]+\|?$/;
const PLACED_ASSET = /\[\[asset:([^\]\s]+)\]\]/g;
const DISPLAY_EQUATION = /\$\$[\s\S]*?\$\$/g;
const NOTE = /<!--[\s\S]*?-->/g;

type Line = { start: number; end: number; text: string };

const listLines = (source: string, start: number, end: number): Line[] => {
  const lines: Line[] = [];
  let index = start;
  while (index < end) {
    const next = source.indexOf('\n', index);
    const lineEnd = next < 0 || next > end ? end : next;
    const text = source.slice(index, lineEnd);
    if (!isHiddenLine(text)) lines.push({ start: index, end: lineEnd, text });
    index = lineEnd + 1;
  }
  return lines;
};

export const listTableCells = (
  source: string,
  start = 0,
  end = source.length,
): SourceBlock[] => {
  const cells: SourceBlock[] = [];
  let row = 0;
  for (const { text, ...place } of listLines(source, start, end)) {
    const line = { ...place, text: text.replaceAll(HIDDEN, ' ') };
    if (!line.text.includes('|')) continue;
    if (TABLE_SEPARATOR.test(line.text.trim())) continue;
    const edges: number[] = [];
    for (let index = 0; index < line.text.length; index += 1) {
      if (line.text[index] === '\\') index += 1;
      else if (line.text[index] === '|') edges.push(index);
    }
    const isOpen = line.text.trimStart().startsWith('|');
    const bounds = [
      ...(isOpen ? [] : [-1]),
      ...edges,
      ...(line.text.trimEnd().endsWith('|') ? [] : [line.text.length]),
    ];
    // The exports leave an empty row out.
    if (line.text.replace(/[|\s]/g, '').length === 0) continue;
    bounds.slice(1).forEach((bound, column) => {
      const from = bounds[column] + 1;
      const inner = line.text.slice(from, bound);
      const lead = inner.length - inner.trimStart().length;
      const cellStart = line.start + from + lead;
      const cellEnd = Math.max(
        cellStart,
        line.start + from + inner.trimEnd().length,
      );
      cells.push({
        kind: 'CELL',
        start: cellStart,
        end: cellEnd,
        textStart: cellStart,
        cell: { row, column },
      });
    });
    row += 1;
  }
  return cells;
};

const isBlank = (character: string): boolean =>
  character === HIDDEN || /\s/.test(character);

const trimBlock = (
  source: string,
  start: number,
  end: number,
): { start: number; end: number } => {
  let from = start;
  let to = end;
  while (from < to && isBlank(source[from])) from += 1;
  while (to > from && isBlank(source[to - 1])) to -= 1;
  return { start: from, end: to };
};

const listBlocks = (
  source: string,
  rangeStart: number,
  rangeEnd: number,
): SourceBlock[] => {
  const blocks: SourceBlock[] = [];
  const push = (
    kind: SourceBlockKind,
    start: number,
    end: number,
    prefix: RegExp | null,
  ) => {
    const trimmed = trimBlock(source, start, end);
    if (trimmed.start >= trimmed.end) return;
    const marker = prefix?.exec(source.slice(trimmed.start, trimmed.end))?.[0];
    blocks.push({
      kind,
      ...trimmed,
      textStart: trimmed.start + (marker?.length ?? 0),
    });
  };
  // Only the start of a line is looked at here, never a place in it.
  const lines = listLines(source, rangeStart, rangeEnd).map((line) => ({
    ...line,
    text: withoutHidden(line.text),
  }));
  let open: { kind: SourceBlockKind; start: number; end: number } | undefined;
  const close = () => {
    if (open === undefined) return;
    push(
      open.kind,
      open.start,
      open.end,
      open.kind === 'LIST_ITEM' ? LIST_ITEM : QUOTE,
    );
    open = undefined;
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = FENCE.exec(line.text)?.[1];
    if (fence !== undefined) {
      close();
      let last = index + 1;
      while (
        last < lines.length &&
        !(FENCE.exec(lines[last].text)?.[1] ?? '').startsWith(fence)
      ) {
        last += 1;
      }
      const end = lines[Math.min(last, lines.length - 1)].end;
      push('CODE', line.start, end, null);
      index = last;
      continue;
    }
    if (line.text.trim().length === 0 || RULE.test(line.text)) {
      close();
      continue;
    }
    if (HEADING.test(line.text)) {
      close();
      push('HEADING', line.start, line.end, HEADING);
      continue;
    }
    if (
      TABLE_ROW.test(line.text) &&
      open === undefined &&
      TABLE_SEPARATOR.test(lines[index + 1]?.text.trim() ?? '')
    ) {
      let last = index;
      while (
        last + 1 < lines.length &&
        lines[last + 1].text.trim().length > 0 &&
        lines[last + 1].text.includes('|')
      ) {
        last += 1;
      }
      blocks.push(...listTableCells(source, line.start, lines[last].end));
      index = last;
      continue;
    }
    if (LIST_ITEM.test(line.text)) {
      close();
      open = { kind: 'LIST_ITEM', start: line.start, end: line.end };
      continue;
    }
    if (open === undefined) {
      open = { kind: 'PARAGRAPH', start: line.start, end: line.end };
    } else open.end = line.end;
  }
  close();
  return blocks;
};

// A display equation prints on a line of its own, even inside a paragraph.
const splitAtEquations = (
  source: string,
  start: number,
  end: number,
): SourceBlock[] => {
  const blocks: SourceBlock[] = [];
  let cursor = start;
  for (const match of source.slice(start, end).matchAll(DISPLAY_EQUATION)) {
    const equationStart = start + match.index;
    blocks.push(...listBlocks(source, cursor, equationStart));
    cursor = equationStart + match[0].length;
    blocks.push({
      kind: 'EQUATION',
      start: equationStart,
      end: cursor,
      textStart: equationStart,
    });
  }
  blocks.push(...listBlocks(source, cursor, end));
  return blocks;
};

export const splitSource = (source: string): SourceSegment[] => {
  const notes = [...source.matchAll(NOTE)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
  const segments: SourceSegment[] = [];
  let cursor = 0;
  for (const match of source.matchAll(PLACED_ASSET)) {
    const { index } = match;
    if (notes.some(({ start, end }) => start <= index && index < end)) continue;
    segments.push({
      blocks: splitAtEquations(source, cursor, index),
      assetKey: match[1],
    });
    cursor = index + match[0].length;
  }
  segments.push({ blocks: splitAtEquations(source, cursor, source.length) });
  return segments;
};

export const listSourceBlocks = (source: string): SourceBlock[] =>
  splitSource(source).flatMap(({ blocks }) => blocks);
