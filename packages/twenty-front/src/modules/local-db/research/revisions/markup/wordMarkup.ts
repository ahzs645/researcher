import {
  alignBlocks,
  type AlignedBlock,
  type BlockReader,
} from './alignBlocks';
import {
  appendInlineChanges,
  appendTokens,
  createRevision,
  createWordElement,
  isMath,
  paragraphTokens,
  type RevisionElement,
  type RevisionStamp,
  type RevisionWriter,
} from './wordInline';
import { checkWordMarkup } from './wordMarkupCheck';
import {
  closeWordPackage,
  createListCarrier,
  createRelationshipCarrier,
  listIdElements,
  listIdOf,
  openWordPackage,
  relationshipTargets,
  wordChild,
  wordChildren,
  type WordPackage,
} from './wordPackage';
import { canonicalWordXml } from './wordCanonical';

// Two versions of a paper as one Word file with tracked changes. Both are made
// by the ordinary export first, and compared as they came out: whatever the
// export puts on paper is compared, and accepting or rejecting every change
// gives one of the two back.

type RowsOrParagraph = { mark?: RevisionElement };

const propertiesXml = (element: Element | undefined): string =>
  element === undefined ? '' : new XMLSerializer().serializeToString(element);

const NOT_IN_A_PROPERTY_CHANGE = ['rPr', 'sectPr', 'pPrChange'];

const createMarkup = (
  before: WordPackage,
  after: WordPackage,
  stamp: RevisionStamp,
) => {
  let revisionCount = 0;
  const writer: RevisionWriter = {
    document: after.document,
    stamp,
    nextId: () => String((revisionCount += 1)),
  };
  const targets = {
    before: relationshipTargets(before),
    after: relationshipTargets(after),
  };
  const keyOf = (element: Element): string =>
    canonicalWordXml(
      element,
      element.ownerDocument === before.document
        ? targets.before
        : targets.after,
    );

  // `before` stands ahead of `after` in what it is told: which mark ends the
  // paragraph, and how the paragraph looked.
  const setParagraphProperties = (
    paragraph: Element,
    { now, was, mark }: RowsOrParagraph & { now?: Element; was?: Element },
    isPropertyChange: boolean,
  ) => {
    const properties =
      now === undefined
        ? createWordElement(writer, 'pPr')
        : (writer.document.importNode(now, true) as Element);
    if (mark !== undefined) {
      let runProperties = wordChild(properties, 'rPr');
      if (runProperties === undefined) {
        runProperties = createWordElement(writer, 'rPr');
        properties.appendChild(runProperties);
      }
      runProperties.insertBefore(
        createRevision(writer, mark),
        runProperties.firstChild,
      );
    }
    if (isPropertyChange) {
      const change = createRevision(writer, 'pPrChange');
      const old = createWordElement(writer, 'pPr');
      for (const child of was === undefined ? [] : wordChildren(was)) {
        if (!NOT_IN_A_PROPERTY_CHANGE.includes(child.localName)) {
          old.appendChild(writer.document.importNode(child, true));
        }
      }
      change.appendChild(old);
      properties.appendChild(change);
    }
    if (properties.childNodes.length > 0) paragraph.appendChild(properties);
  };

  const wholeParagraph = (
    source: Element,
    revision: RevisionElement,
    {
      isMarked = true,
      looksLike,
    }: { isMarked?: boolean; looksLike?: Element } = {},
  ): Element => {
    const paragraph = createWordElement(writer, 'p');
    const own = wordChild(source, 'pPr');
    const other =
      looksLike === undefined ? undefined : wordChild(looksLike, 'pPr');
    const isPropertyChange =
      looksLike !== undefined && propertiesXml(own) !== propertiesXml(other);
    setParagraphProperties(
      paragraph,
      {
        now: revision === 'del' && looksLike !== undefined ? other : own,
        was: revision === 'del' ? own : other,
        ...(isMarked ? { mark: revision } : {}),
      },
      isPropertyChange,
    );
    appendTokens(writer, paragraph, paragraphTokens(source, keyOf), revision);
    return paragraph;
  };

  const changedParagraph = (
    old: Element,
    current: Element,
    mark?: RevisionElement,
  ): Element => {
    const paragraph = createWordElement(writer, 'p');
    const was = wordChild(old, 'pPr');
    const now = wordChild(current, 'pPr');
    setParagraphProperties(
      paragraph,
      { was, now, mark },
      propertiesXml(was) !== propertiesXml(now),
    );
    appendInlineChanges(
      writer,
      paragraph,
      paragraphTokens(old, keyOf),
      paragraphTokens(current, keyOf),
    );
    return paragraph;
  };

  const wholeRow = (source: Element, revision: RevisionElement): Element => {
    const row = writer.document.importNode(source, true) as Element;
    let properties = wordChild(row, 'trPr');
    if (properties === undefined) {
      properties = createWordElement(writer, 'trPr');
      row.insertBefore(properties, row.firstChild);
    }
    properties.appendChild(createRevision(writer, revision));
    for (const cell of wordChildren(row, 'tc')) {
      for (const paragraph of wordChildren(cell, 'p')) {
        cell.replaceChild(wholeParagraph(paragraph, revision), paragraph);
      }
    }
    return row;
  };

  const wholeTable = (source: Element, revision: RevisionElement): Element => {
    const table = writer.document.importNode(source, true) as Element;
    for (const row of wordChildren(table, 'tr')) {
      table.replaceChild(wholeRow(row, revision), row);
    }
    return table;
  };

  const cellsOf = (row: Element) => wordChildren(row, 'tc');
  // Rows can be told apart cell by cell only if they have the same cells.
  const rowShape = (row: Element): string =>
    [
      propertiesXml(wordChild(row, 'trPr')),
      ...cellsOf(row).map(
        (cell) =>
          `${propertiesXml(wordChild(cell, 'tcPr'))}${wordChildren(cell, 'p').length}`,
      ),
    ].join('|');

  const changedTable = (old: Element, current: Element): Element | null => {
    const shape = (table: Element) =>
      `${propertiesXml(wordChild(table, 'tblPr'))}${propertiesXml(wordChild(table, 'tblGrid'))}`;
    if (shape(old) !== shape(current)) return null;
    const rows = alignBlocks(
      wordChildren(old, 'tr'),
      wordChildren(current, 'tr'),
      {
        keyOf,
        kindOf: rowShape,
        textOf: textOfBlock,
      },
    );
    // A cell over several rows would reach into rows of the other version.
    const hasTallCells = [old, current].some(
      (table) => table.getElementsByTagName('w:vMerge').length > 0,
    );
    if (
      hasTallCells &&
      rows.some(({ kind }) => kind === 'ADDED' || kind === 'REMOVED')
    ) {
      return null;
    }
    const table = writer.document.importNode(current, false) as Element;
    for (const child of wordChildren(current)) {
      if (child.localName !== 'tr') {
        table.appendChild(writer.document.importNode(child, true));
      }
    }
    for (const entry of rows) {
      if (entry.kind === 'REMOVED') {
        table.appendChild(wholeRow(entry.before, 'del'));
      } else if (entry.kind === 'ADDED') {
        table.appendChild(wholeRow(entry.after, 'ins'));
      } else {
        const row = writer.document.importNode(entry.after, true) as Element;
        if (entry.kind === 'CHANGED') {
          const oldCells = cellsOf(entry.before);
          cellsOf(row).forEach((cell, index) => {
            const oldParagraphs = wordChildren(oldCells[index], 'p');
            wordChildren(cell, 'p').forEach((paragraph, position) => {
              if (keyOf(paragraph) !== keyOf(oldParagraphs[position])) {
                cell.replaceChild(
                  changedParagraph(oldParagraphs[position], paragraph),
                  paragraph,
                );
              }
            });
          });
        }
        table.appendChild(row);
      }
    }
    return table;
  };

  return {
    writer,
    keyOf,
    wholeParagraph,
    changedParagraph,
    wholeTable,
    changedTable,
  };
};

// Cell by cell, so the last word of one does not run into the next.
const textOfBlock = (element: Element): string =>
  isParagraph(element)
    ? (element.textContent ?? '')
    : Array.from(element.getElementsByTagName('w:p'))
        .map((paragraph) => paragraph.textContent ?? '')
        .join(' ');

const isParagraph = (element: Element): boolean => element.localName === 'p';
const isTable = (element: Element): boolean => element.localName === 'tbl';

const kindOf = (element: Element): string => {
  if (!isParagraph(element)) return element.localName;
  if (element.getElementsByTagName('w:drawing').length > 0) return 'picture';
  return Array.from(element.children).some(isMath) &&
    Array.from(element.getElementsByTagName('w:t'))
      .map((text) => text.textContent ?? '')
      .join('')
      .replace(/[\s().\dA-Z]/g, '').length === 0
    ? 'equation'
    : 'text';
};

// The last paragraph mark of a document cannot be inserted or deleted. When
// the last paragraphs of both versions are different ones, they share it.
const withSharedLastParagraph = (
  aligned: AlignedBlock<Element>[],
): AlignedBlock<Element>[] => {
  const lastPair = aligned.findLastIndex(
    ({ kind }) => kind === 'SAME' || kind === 'CHANGED',
  );
  const tail = aligned.slice(lastPair + 1);
  const removed = tail.flatMap((entry) =>
    entry.kind === 'REMOVED' ? [entry] : [],
  );
  const added = tail.flatMap((entry) =>
    entry.kind === 'ADDED' ? [entry] : [],
  );
  const lastRemoved = removed.at(-1);
  const lastAdded = added.at(-1);
  return lastRemoved !== undefined &&
    lastAdded !== undefined &&
    isParagraph(lastRemoved.before) &&
    isParagraph(lastAdded.after)
    ? [
        ...aligned.slice(0, lastPair + 1),
        ...removed.slice(0, -1),
        ...added.slice(0, -1),
        {
          kind: 'CHANGED',
          before: lastRemoved.before,
          after: lastAdded.after,
        },
      ]
    : aligned;
};

export type WordMarkup = {
  bytes: Uint8Array;
  // False when accepting or rejecting every change would not give exactly the
  // new or the old text back.
  isExact: boolean;
};

export const createWordMarkup = (
  beforeBytes: Uint8Array,
  afterBytes: Uint8Array,
  stamp: RevisionStamp,
): WordMarkup => {
  const before = openWordPackage(beforeBytes);
  const after = openWordPackage(afterBytes);
  const markup = createMarkup(before, after, stamp);
  const { keyOf, writer } = markup;
  const blocksOf = ({ body }: WordPackage) =>
    wordChildren(body).filter(({ localName }) => localName !== 'sectPr');
  const reader: BlockReader<Element> = {
    keyOf,
    kindOf,
    textOf: textOfBlock,
    baseSimilarity: (kind) =>
      kind === 'picture' || kind === 'equation' ? 0.5 : 0,
  };
  const aligned = withSharedLastParagraph(
    alignBlocks(blocksOf(before), blocksOf(after), reader),
  );

  // Which list became which, from the items they still share.
  const listMatches = new Map<string, string>();
  for (const entry of aligned) {
    if (entry.kind !== 'SAME' && entry.kind !== 'CHANGED') continue;
    const old = listIdElements(entry.before)[0];
    const current = listIdElements(entry.after)[0];
    if (old === undefined || current === undefined) continue;
    if (
      !listMatches.has(listIdOf(old)) &&
      ![...listMatches.values()].includes(listIdOf(current))
    ) {
      listMatches.set(listIdOf(old), listIdOf(current));
    }
  }
  const carryRelationships = createRelationshipCarrier(before, after);
  const carryLists = createListCarrier(before, after, listMatches);
  for (const entry of aligned) {
    if (entry.kind === 'ADDED') continue;
    carryRelationships(entry.before);
    carryLists(entry.before);
  }
  // The old elements now speak of the new file's pictures and lists.
  const keyInNew = (element: Element) =>
    canonicalWordXml(element, relationshipTargets(after));
  const mergedMarkup = createMarkup(
    { ...before, relationships: after.relationships, files: after.files },
    after,
    stamp,
  );
  const { wholeParagraph, changedParagraph, wholeTable, changedTable } =
    mergedMarkup;

  const lastPair = aligned.findLastIndex(
    ({ kind }) => kind === 'SAME' || kind === 'CHANGED',
  );
  const tail = aligned.slice(lastPair + 1);
  const pair = aligned[lastPair];
  // New paragraphs after the last one, or the last ones gone: the end of the
  // paragraph before them is what was inserted or deleted.
  const isTailShifted =
    tail.length > 0 &&
    pair !== undefined &&
    'before' in pair &&
    'after' in pair &&
    isParagraph(pair.after) &&
    tail.every(
      (entry) =>
        entry.kind === tail[0].kind &&
        isParagraph('after' in entry ? entry.after : entry.before),
    );
  const tailMark: RevisionElement | undefined = !isTailShifted
    ? undefined
    : tail[0].kind === 'ADDED'
      ? 'ins'
      : 'del';

  const merged: Element[] = [];
  const pushTable = (table: Element) => {
    const previous = merged.at(-1);
    if (previous !== undefined && isTable(previous)) {
      // Word would join two tables that touch. This line is both inserted and
      // deleted, so neither version has it.
      const separator = createWordElement(writer, 'p');
      const properties = createWordElement(writer, 'pPr');
      const runProperties = createWordElement(writer, 'rPr');
      runProperties.appendChild(createRevision(mergedMarkup.writer, 'ins'));
      runProperties.appendChild(createRevision(mergedMarkup.writer, 'del'));
      properties.appendChild(runProperties);
      separator.appendChild(properties);
      merged.push(separator);
    }
    merged.push(table);
  };
  aligned.forEach((entry, index) => {
    const isLast = index === aligned.length - 1;
    if (entry.kind === 'REMOVED' || entry.kind === 'ADDED') {
      const source = entry.kind === 'REMOVED' ? entry.before : entry.after;
      const revision = entry.kind === 'REMOVED' ? 'del' : 'ins';
      if (isTable(source)) pushTable(wholeTable(source, revision));
      else if (isParagraph(source)) {
        merged.push(
          isTailShifted && isLast && 'before' in pair && 'after' in pair
            ? wholeParagraph(source, revision, {
                isMarked: false,
                looksLike: revision === 'ins' ? pair.before : pair.after,
              })
            : wholeParagraph(source, revision),
        );
      } else if (entry.kind === 'ADDED') {
        merged.push(source);
      }
      return;
    }
    const mark = index === lastPair ? tailMark : undefined;
    if (
      mark === undefined &&
      entry.kind === 'SAME' &&
      keyInNew(entry.before) === keyInNew(entry.after) &&
      listIdElements(entry.before).map(listIdOf).join() ===
        listIdElements(entry.after).map(listIdOf).join()
    ) {
      merged.push(entry.after);
      return;
    }
    if (isParagraph(entry.after) && isParagraph(entry.before)) {
      merged.push(changedParagraph(entry.before, entry.after, mark));
      return;
    }
    if (isTable(entry.after) && isTable(entry.before)) {
      const table = changedTable(entry.before, entry.after);
      if (table !== null) {
        merged.push(table);
        return;
      }
      pushTable(wholeTable(entry.before, 'del'));
      pushTable(wholeTable(entry.after, 'ins'));
      return;
    }
    merged.push(entry.after);
  });

  const section = wordChild(after.body, 'sectPr');
  after.body.replaceChildren(
    ...merged,
    ...(section === undefined ? [] : [section]),
  );
  const bytes = closeWordPackage(after);
  return { bytes, isExact: checkWordMarkup(bytes, beforeBytes, afterBytes) };
};
