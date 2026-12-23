import { diffSequences } from '@/local-db/research/history/researchHistorySequenceDiff';

import { type ReceivedGroup } from './receivedGroups';
import { type SentParagraph } from './wordReviewTypes';

// Which paragraphs of the file are which of the sent copy: by the invisible
// marks first, then by the words. A stretch without a partner on either side
// was added or taken away.
export type ParagraphMatch = { groups: number[]; sent: number[] };

const wordsOf = (text: string): string[] =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

// How much of the shorter text the two share, from 0 to 1.
export const textLikeness = (first: string, second: string): number => {
  if (first === second) return 1;
  const firstWords = wordsOf(first);
  const secondWords = wordsOf(second);
  const longest = Math.max(firstWords.length, secondWords.length);
  if (longest === 0) return first.trim() === second.trim() ? 1 : 0;
  const counts = new Map<string, number>();
  for (const word of firstWords) counts.set(word, (counts.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of secondWords) {
    const left = counts.get(word) ?? 0;
    if (left === 0) continue;
    counts.set(word, left - 1);
    shared += 1;
  }
  return shared / longest;
};

const LIKELY = 0.5;
// Words left of a paragraph under whose mark another text now stands.
const LEFT_OVER = 0.2;

const shareOfWords = (part: string, whole: string): number => {
  const words = wordsOf(part);
  if (words.length === 0) return 1;
  const present = new Set(wordsOf(whole));
  return words.filter((word) => present.has(word)).length / words.length;
};

const isSamePlace = (group: ReceivedGroup, sent: SentParagraph): boolean =>
  (group.paragraphs[0].place.kind === 'cell') === (sent.cell !== undefined);

export const matchParagraphs = (
  groups: ReceivedGroup[],
  sent: SentParagraph[],
): ParagraphMatch[] => {
  const sentByMark = new Map(sent.map(({ mark }, index) => [mark, index]));
  const sentOfGroup: number[][] = groups.map(() => []);
  const groupOfSent = new Map<number, number>();
  const claim = (group: number, index: number) => {
    if (groupOfSent.has(index)) return;
    groupOfSent.set(index, group);
    sentOfGroup[group].push(index);
  };

  groups.forEach((group, groupIndex) => {
    const marked = group.paragraphs
      .flatMap(({ marks }) => marks)
      .flatMap(({ name }) => sentByMark.get(name) ?? [])
      .filter((index) => isSamePlace(group, sent[index]));
    for (const index of marked) {
      // The mark of a deleted paragraph moves into its neighbour.
      const isLeftOver =
        marked.length > 1 &&
        sent[index].text.length > 0 &&
        shareOfWords(sent[index].text, group.original) < LEFT_OVER;
      const isEmptied =
        sent[index].text.trim().length > 0 &&
        group.original.length === 0 &&
        group.pieces.length > 0;
      if (!isLeftOver && !isEmptied) claim(groupIndex, index);
    }
  });

  // What has no mark: the same words in the same order come first.
  const freeGroups = groups
    .map((_, index) => index)
    .filter((index) => sentOfGroup[index].length === 0);
  const freeSent = sent
    .map((_, index) => index)
    .filter((index) => !groupOfSent.has(index));
  const isBetween = (group: number, index: number): boolean => {
    for (let before = group - 1; before >= 0; before -= 1) {
      const last = sentOfGroup[before].at(-1);
      if (last !== undefined) {
        if (last > index) return false;
        break;
      }
    }
    for (let after = group + 1; after < groups.length; after += 1) {
      const first = sentOfGroup[after][0];
      if (first !== undefined) return first > index;
    }
    return true;
  };
  const keyOfGroup = (index: number) => {
    const { place } = groups[index].paragraphs[0];
    return place.kind === 'cell'
      ? `${groups[index].original}\u0000cell`
      : groups[index].original;
  };
  const same = diffSequences(
    freeGroups.map((index) => ({ index, key: keyOfGroup(index) })),
    freeSent.map((index) => ({
      index,
      key:
        sent[index].cell === undefined
          ? sent[index].text
          : `${sent[index].text}\u0000cell`,
    })),
    ({ key }) => key,
  );
  let groupCursor = 0;
  for (const { kind, items } of same) {
    for (const item of items) {
      if (kind === 'ADDED') continue;
      if (kind === 'SAME') {
        const group = freeGroups[groupCursor];
        if (isBetween(group, item.index)) claim(group, item.index);
      }
      groupCursor += 1;
    }
  }
  // Then the likeliest partner between the neighbours that are known.
  for (const groupIndex of freeGroups) {
    if (sentOfGroup[groupIndex].length > 0) continue;
    const { original } = groups[groupIndex];
    if (original.trim().length === 0) continue;
    let best: { index: number; likeness: number } | undefined;
    for (const index of freeSent) {
      if (
        groupOfSent.has(index) ||
        !isSamePlace(groups[groupIndex], sent[index]) ||
        !isBetween(groupIndex, index)
      ) {
        continue;
      }
      const likeness = textLikeness(original, sent[index].text);
      if (likeness >= LIKELY && likeness > (best?.likeness ?? 0)) {
        best = { index, likeness };
      }
    }
    if (best !== undefined) claim(groupIndex, best.index);
  }

  // Table cells between the same neighbours, one for one: a number typed over
  // another has no word in common with it.
  for (const groupIndex of freeGroups) {
    if (sentOfGroup[groupIndex].length > 0) continue;
    const previous = sentOfGroup[groupIndex - 1]?.at(-1);
    if (previous === undefined) continue;
    const index = previous + 1;
    const own = sent[index];
    const { place } = groups[groupIndex].paragraphs[0];
    const { place: placeBefore } = groups[groupIndex - 1].paragraphs[0];
    if (
      own?.cell !== undefined &&
      !groupOfSent.has(index) &&
      place.kind === 'cell' &&
      placeBefore.kind === 'cell' &&
      sent[previous].cell !== undefined &&
      place.column === own.cell.column &&
      place.row - placeBefore.row === own.cell.row - sent[previous].cell.row
    ) {
      claim(groupIndex, index);
    }
  }

  // A paragraph cut in two without tracking: the second half has no mark, but
  // its words are the ones missing from the first.
  const matches: ParagraphMatch[] = [];
  groups.forEach((group, groupIndex) => {
    const previous = matches[matches.length - 1];
    if (sentOfGroup[groupIndex].length === 0 && previous !== undefined) {
      const owner = previous.sent.at(-1);
      const isRest =
        owner !== undefined &&
        previous.groups.at(-1) === groupIndex - 1 &&
        isSamePlace(group, sent[owner]) &&
        sent[owner].cell === undefined &&
        group.original.trim().length > 0 &&
        sent[owner].text.trimEnd().endsWith(group.original.trimEnd()) &&
        !groups[groupIndex - 1].original
          .trimEnd()
          .endsWith(group.original.trimEnd());
      if (isRest) {
        previous.groups.push(groupIndex);
        return;
      }
    }
    matches.push({
      groups: [groupIndex],
      sent: [...sentOfGroup[groupIndex]].sort((a, b) => a - b),
    });
  });
  // What was sent and is nowhere in the file, at the place it had.
  sent.forEach((_, index) => {
    if (groupOfSent.has(index)) return;
    const after = matches.findIndex(({ sent: own }) =>
      own.some((other) => other > index),
    );
    matches.splice(after < 0 ? matches.length : after, 0, {
      groups: [],
      sent: [index],
    });
  });
  return matches;
};
