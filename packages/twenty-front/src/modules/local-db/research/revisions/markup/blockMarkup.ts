import { EQUATION_LABEL_SEPARATOR } from '@/local-db/research/manuscript/manuscriptBlocks';
import {
  markRevision,
  type RevisionKind,
} from '@/local-db/research/manuscript/manuscriptRevisionMarks';

import { alignBlocks, type BlockReader } from './alignBlocks';
import {
  contentText,
  type InlineContent,
  markContent,
  mergeContent,
  mergeStrings,
  printedText,
} from './blockInline';

// Two versions of a paper as one run of blocks, for the marked-up PDF, and the
// list of changes an author can point a reviewer to.

type TableCell = {
  type: 'tableCell';
  props: { colspan?: number; rowspan?: number };
  content: InlineContent[];
};
type TableContent = {
  type: 'tableContent';
  columnWidths: (number | undefined)[];
  headerRows?: number;
  headerCols?: number;
  rows: { cells: TableCell[] }[];
};

export type PrintBlock = {
  id: string;
  type: string;
  props: Record<string, unknown>;
  content?: InlineContent[] | TableContent;
  children: PrintBlock[];
};

export type PaperChangeSubject =
  | 'TEXT'
  | 'HEADING'
  | 'CAPTION'
  | 'TABLE'
  | 'FIGURE'
  | 'EQUATION';

export type PaperChange = {
  id: string;
  subject: PaperChangeSubject;
  kind: 'ADDED' | 'REMOVED' | 'CHANGED';
  // The heading it stands under, in the new version.
  under: string;
  // As printed. Empty where there is nothing to read on that side.
  before: string;
  after: string;
  // “Table 1”, read from the caption above it.
  label?: string;
};

export type BlockMarkup = {
  blocks: PrintBlock[];
  revisionByBlockId: Map<string, RevisionKind>;
  changes: PaperChange[];
  // What was changed but cannot be shown.
  notes: string[];
};

const isTableContent = (
  content: PrintBlock['content'],
): content is TableContent => content !== undefined && !Array.isArray(content);

const inlineOf = ({ content }: PrintBlock): InlineContent[] =>
  Array.isArray(content) ? content : [];

const cellText = (cell: TableCell): string => contentText(cell.content);
const rowText = (row: TableContent['rows'][number]): string =>
  row.cells.map(cellText).join(' | ');

const isEquation = ({ type, props }: PrintBlock): boolean =>
  type === 'paragraph' && props.textColor === 'equation';
const isCaption = ({ props }: PrintBlock): boolean =>
  props.textColor === 'figure-caption' || props.textColor === 'table-caption';

const kindOf = (block: PrintBlock): string =>
  isEquation(block)
    ? 'equation'
    : isCaption(block)
      ? 'caption'
      : block.type === 'paragraph'
        ? `paragraph-${block.props.textColor}`
        : block.type;

const keyOf = (block: PrintBlock): string =>
  JSON.stringify([
    block.type,
    // The name of a picture is for screen readers.
    { ...block.props, name: undefined },
    block.content,
    block.children.map(keyOf),
  ]);

const blockText = (block: PrintBlock): string =>
  isTableContent(block.content)
    ? block.content.rows.map(rowText).join('\n')
    : block.type === 'image'
      ? String(block.props.caption ?? '')
      : contentText(inlineOf(block));

// An equation as printed keeps its LaTeX: there is nothing better to quote.
const readable = (block: PrintBlock): string =>
  isEquation(block)
    ? blockText(block).split(EQUATION_LABEL_SEPARATOR).join(' ').trim()
    : printedText(blockText(block)).trim();

const subjectOf = (block: PrintBlock): PaperChangeSubject =>
  isEquation(block)
    ? 'EQUATION'
    : isCaption(block)
      ? 'CAPTION'
      : block.type === 'heading'
        ? 'HEADING'
        : block.type === 'table'
          ? 'TABLE'
          : block.type === 'image'
            ? 'FIGURE'
            : 'TEXT';

const reader: BlockReader<PrintBlock> = {
  keyOf,
  kindOf,
  textOf: blockText,
  baseSimilarity: (kind) => (kind === 'image' || kind === 'equation' ? 0.5 : 0),
};

const mergeTables = (
  before: TableContent,
  after: TableContent,
): TableContent | null => {
  const shape = ({ columnWidths, headerRows, headerCols }: TableContent) =>
    JSON.stringify([columnWidths, headerRows, headerCols]);
  const cellShape = (row: TableContent['rows'][number]) =>
    JSON.stringify(row.cells.map(({ props }) => props));
  if (shape(before) !== shape(after)) return null;
  const rows = alignBlocks(before.rows, after.rows, {
    keyOf: (row) => JSON.stringify(row),
    kindOf: cellShape,
    textOf: rowText,
  });
  const isUneven = rows.some(
    ({ kind }) => kind === 'ADDED' || kind === 'REMOVED',
  );
  const hasTallCells = [before, after].some((table) =>
    table.rows.some((row) =>
      row.cells.some(({ props }) => (props.rowspan ?? 1) > 1),
    ),
  );
  // A cell over several rows would reach into rows of the other version, and
  // a header row more or less would make the wrong row a header.
  const changesHeader = rows
    .slice(0, before.headerRows ?? 0)
    .some(({ kind }) => kind === 'ADDED' || kind === 'REMOVED');
  if (isUneven && (hasTallCells || changesHeader)) return null;
  const markRow = (row: TableContent['rows'][number], kind: RevisionKind) => ({
    cells: row.cells.map((cell) => ({
      ...cell,
      content: markContent(cell.content, kind),
    })),
  });
  return {
    ...after,
    rows: rows.map((entry) =>
      entry.kind === 'REMOVED'
        ? markRow(entry.before, 'REMOVED')
        : entry.kind === 'ADDED'
          ? markRow(entry.after, 'ADDED')
          : entry.kind === 'SAME'
            ? entry.after
            : {
                cells: entry.after.cells.map((cell, index) => ({
                  ...cell,
                  content: mergeContent(
                    entry.before.cells[index].content,
                    cell.content,
                  ),
                })),
              },
    ),
  };
};

export const mergePrintBlocks = (
  before: PrintBlock[],
  after: PrintBlock[],
): BlockMarkup => {
  const revisionByBlockId = new Map<string, RevisionKind>();
  const changes: PaperChange[] = [];
  const notes: string[] = [];
  let under = '';
  let tableLabel: string | undefined;
  let count = 0;

  const report = (
    kind: PaperChange['kind'],
    old: PrintBlock | null,
    current: PrintBlock | null,
    subject?: PaperChangeSubject,
  ) => {
    const block = current ?? old;
    if (block === null || block.type === 'pageBreak') return;
    count += 1;
    changes.push({
      id: `change-${count}`,
      subject: subject ?? subjectOf(block),
      kind,
      under,
      before: old === null ? '' : readable(old),
      after: current === null ? '' : readable(current),
      ...(block.type === 'table' && tableLabel !== undefined
        ? { label: tableLabel }
        : {}),
    });
  };

  const markBlock = (block: PrintBlock, kind: RevisionKind): PrintBlock => {
    // The two versions were laid out apart, so their ids can meet.
    const id = `${kind.toLowerCase()}-${block.id}`;
    const children = block.children.map((child) => markBlock(child, kind));
    if (block.type === 'image' || isEquation(block)) {
      revisionByBlockId.set(id, kind);
      return {
        ...block,
        id,
        children,
        props:
          block.type === 'image'
            ? {
                ...block.props,
                caption: markRevision(String(block.props.caption ?? ''), kind),
              }
            : block.props,
      };
    }
    const { content } = block;
    return {
      ...block,
      id,
      children,
      content: isTableContent(content)
        ? {
            ...content,
            rows: content.rows.map((row) => ({
              cells: row.cells.map((cell) => ({
                ...cell,
                content: markContent(cell.content, kind),
              })),
            })),
          }
        : markContent(inlineOf(block), kind),
    };
  };

  const mergeImages = (old: PrintBlock, current: PrintBlock): PrintBlock[] => {
    const caption = mergeStrings(
      String(old.props.caption ?? ''),
      String(current.props.caption ?? ''),
    );
    const merged = {
      ...current,
      props: { ...current.props, caption },
    };
    const name = readable(current).split('. ')[0] || 'A figure';
    if (old.props.url === current.props.url) {
      if (old.props.previewWidth !== current.props.previewWidth) {
        notes.push(`${name} is printed at another size.`);
      }
      if (caption !== current.props.caption) {
        report('CHANGED', old, current, 'CAPTION');
      }
      return [merged];
    }
    report('CHANGED', old, current);
    const removed: PrintBlock = {
      ...old,
      id: `removed-${old.id}`,
      props: { ...old.props, caption: '' },
    };
    const added = { ...merged, id: `added-${current.id}` };
    revisionByBlockId.set(removed.id, 'REMOVED');
    revisionByBlockId.set(added.id, 'ADDED');
    return [removed, added];
  };

  const mergeEquations = (
    old: PrintBlock,
    current: PrintBlock,
  ): PrintBlock[] => {
    const [oldLatex, oldLabel = ''] = blockText(old).split(
      EQUATION_LABEL_SEPARATOR,
    );
    const [latex, label = ''] = blockText(current).split(
      EQUATION_LABEL_SEPARATOR,
    );
    if (oldLatex !== latex) {
      report('CHANGED', old, current);
      return [markBlock(old, 'REMOVED'), markBlock(current, 'ADDED')];
    }
    // Only its number moved.
    return [
      {
        ...current,
        content: [
          {
            type: 'text',
            text: `${latex}${EQUATION_LABEL_SEPARATOR}${mergeStrings(oldLabel, label)}`,
            styles: {},
          },
        ],
      },
    ];
  };

  const mergeChanged = (old: PrintBlock, current: PrintBlock): PrintBlock[] => {
    if (current.type === 'image') return mergeImages(old, current);
    if (isEquation(current)) return mergeEquations(old, current);
    if (isTableContent(current.content) && isTableContent(old.content)) {
      report('CHANGED', old, current);
      const content = mergeTables(old.content, current.content);
      return content === null
        ? [markBlock(old, 'REMOVED'), markBlock(current, 'ADDED')]
        : [{ ...current, content }];
    }
    const content = mergeContent(inlineOf(old), inlineOf(current));
    if (blockText(old) !== blockText(current)) {
      report('CHANGED', old, current);
    } else if (
      JSON.stringify(old.content) !== JSON.stringify(current.content)
    ) {
      report('CHANGED', old, current);
      notes.push(
        `“${readable(current).slice(0, 60)}” only changed in bold, italics or a link. It is shown as taken out and put back.`,
      );
    }
    if (current.type === 'heading' && old.props.level !== current.props.level) {
      notes.push(
        `The heading “${readable(current)}” moved from level ${Number(old.props.level) - 1} to level ${Number(current.props.level) - 1}.`,
      );
    }
    return [
      {
        ...current,
        content,
        children: mergeList(old.children, current.children),
      },
    ];
  };

  const mergeList = (
    oldBlocks: PrintBlock[],
    currentBlocks: PrintBlock[],
  ): PrintBlock[] =>
    alignBlocks(oldBlocks, currentBlocks, reader).flatMap((entry) => {
      const block = entry.kind === 'REMOVED' ? entry.before : entry.after;
      if (entry.kind !== 'REMOVED' && block.type === 'heading') {
        under = readable(block);
      }
      if (block.type !== 'table') {
        tableLabel = isCaption(block)
          ? /^Table [A-Z]?[\d.]*\d/.exec(readable(block))?.[0]
          : undefined;
      }
      switch (entry.kind) {
        case 'SAME':
          return [entry.after];
        case 'CHANGED':
          return mergeChanged(entry.before, entry.after);
        case 'ADDED':
          if (entry.after.type === 'pageBreak') return [entry.after];
          report('ADDED', null, entry.after);
          return [markBlock(entry.after, 'ADDED')];
        case 'REMOVED':
          // The pages are those of the new version.
          if (entry.before.type === 'pageBreak') return [];
          report('REMOVED', entry.before, null);
          return [markBlock(entry.before, 'REMOVED')];
      }
    });

  const blocks = mergeList(before, after);
  return { blocks, revisionByBlockId, changes, notes };
};
