export type SequenceChange<TItem> = {
  kind: 'SAME' | 'ADDED' | 'REMOVED';
  items: TItem[];
};

// Past this many edits two texts have little in common. Working out the exact
// shortest list would take long and read no better.
const MAX_EDITS = 1500;

type Step = 'SAME' | 'ADDED' | 'REMOVED';

// Myers' shortest edit script, or null when it is longer than MAX_EDITS.
const findSteps = (before: string[], after: string[]): Step[] | null => {
  const limit = Math.min(MAX_EDITS, before.length + after.length);
  // Furthest `before` index reached on each diagonal, one copy per edit count.
  const history: Int32Array[] = [];
  let furthest = new Int32Array(3);
  for (let edits = 0; edits <= limit; edits += 1) {
    const next = new Int32Array(2 * edits + 3);
    for (let diagonal = -edits; diagonal <= edits; diagonal += 2) {
      const previous = (offset: number) =>
        furthest[diagonal + offset + edits] ?? 0;
      let beforeIndex =
        edits === 0
          ? 0
          : diagonal === -edits ||
              (diagonal !== edits && previous(-1) < previous(1))
            ? previous(1)
            : previous(-1) + 1;
      while (
        beforeIndex < before.length &&
        beforeIndex - diagonal < after.length &&
        before[beforeIndex] === after[beforeIndex - diagonal]
      ) {
        beforeIndex += 1;
      }
      next[diagonal + edits + 1] = beforeIndex;
      if (
        beforeIndex >= before.length &&
        beforeIndex - diagonal >= after.length
      ) {
        return walkBack(history, before.length, after.length, edits);
      }
    }
    history.push(next);
    furthest = next;
  }
  return null;
};

const walkBack = (
  history: Int32Array[],
  beforeLength: number,
  afterLength: number,
  edits: number,
): Step[] => {
  const steps: Step[] = [];
  let beforeIndex = beforeLength;
  let afterIndex = afterLength;
  for (let count = edits; count > 0; count -= 1) {
    const diagonal = beforeIndex - afterIndex;
    const furthest = history[count - 1];
    const previous = (offset: number) =>
      furthest[diagonal + offset + count] ?? 0;
    const isAddition =
      diagonal === -count || (diagonal !== count && previous(-1) < previous(1));
    const previousBefore = isAddition ? previous(1) : previous(-1);
    const previousAfter = previousBefore - (diagonal + (isAddition ? 1 : -1));
    const editBefore = isAddition ? previousBefore : previousBefore + 1;
    while (beforeIndex > editBefore) {
      steps.push('SAME');
      beforeIndex -= 1;
    }
    steps.push(isAddition ? 'ADDED' : 'REMOVED');
    beforeIndex = previousBefore;
    afterIndex = previousAfter;
  }
  while (beforeIndex > 0) {
    steps.push('SAME');
    beforeIndex -= 1;
  }
  return steps.reverse();
};

// `keyOf` says when two items count as the same.
export const diffSequences = <TItem>(
  before: TItem[],
  after: TItem[],
  keyOf: (item: TItem) => string = String,
): SequenceChange<TItem>[] => {
  const beforeKeys = before.map(keyOf);
  const afterKeys = after.map(keyOf);
  let start = 0;
  while (
    start < before.length &&
    start < after.length &&
    beforeKeys[start] === afterKeys[start]
  ) {
    start += 1;
  }
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    beforeKeys[before.length - 1 - end] === afterKeys[after.length - 1 - end]
  ) {
    end += 1;
  }

  const changes: SequenceChange<TItem>[] = [];
  const push = (kind: Step, items: TItem[]) => {
    if (items.length === 0) return;
    const last = changes.at(-1);
    if (last?.kind !== kind) changes.push({ kind, items: [...items] });
    else for (const item of items) last.items.push(item);
  };

  push('SAME', after.slice(0, start));
  const steps = findSteps(
    beforeKeys.slice(start, before.length - end),
    afterKeys.slice(start, after.length - end),
  );
  if (steps === null) {
    push('REMOVED', before.slice(start, before.length - end));
    push('ADDED', after.slice(start, after.length - end));
  } else {
    let beforeIndex = start;
    let afterIndex = start;
    for (const step of steps) {
      push(step, [
        step === 'REMOVED' ? before[beforeIndex] : after[afterIndex],
      ]);
      if (step !== 'ADDED') beforeIndex += 1;
      if (step !== 'REMOVED') afterIndex += 1;
    }
  }
  push('SAME', after.slice(after.length - end));
  return changes;
};

// Runs of removed and added items with nothing kept between them, side by side.
export const listReplacements = <TItem>(
  changes: SequenceChange<TItem>[],
): Array<{ removed: TItem[]; added: TItem[] }> => {
  const replacements: Array<{ removed: TItem[]; added: TItem[] }> = [];
  let current: { removed: TItem[]; added: TItem[] } | undefined;
  for (const { kind, items } of changes) {
    if (kind === 'SAME') {
      current = undefined;
      continue;
    }
    if (current === undefined) {
      current = { removed: [], added: [] };
      replacements.push(current);
    }
    const side = kind === 'REMOVED' ? 'removed' : 'added';
    current[side] = current[side].concat(items);
  }
  return replacements;
};
