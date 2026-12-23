import {
  EMPTY_LINE_RE,
  hiddenPassageRanges,
  readOptionalPassages,
} from '@/local-db/research/optional-passages/optionalPassages';
import { type PaperTextReport } from '@/local-db/research/paper-text/paperTextTypes';

import {
  type HiddenText,
  type ReviewItem,
  type SourceSplice,
} from './wordReviewTypes';

// Parts of the stored text that a Word file did not print: the marks of an
// optional passage, its wording for the other side of the switch, the place of
// a figure that is off. A co-author never saw them, so nothing they did can
// change or delete them.

// Stands for one hidden character, so every other one keeps its place.
export const HIDDEN = '\u0000';

const PLACED_ASSET = /\n*\[\[asset:([^\]\s]+)\]\]/g;

export const findHiddenText = (
  source: string,
  {
    isGroupOn,
    switchedOffParts,
  }: { isGroupOn: (group: string) => boolean } & Pick<
    PaperTextReport,
    'switchedOffParts'
  >,
): HiddenText[] => {
  const ranges: HiddenText[] = hiddenPassageRanges(source, isGroupOn).map(
    ({ start, end }) => ({ start, end }),
  );
  const offFigures = new Set(
    switchedOffParts
      .filter(({ objectName }) => objectName === 'figure')
      .map(({ key }) => key.toLowerCase()),
  );
  if (offFigures.size > 0) {
    for (const match of source.matchAll(PLACED_ASSET)) {
      const key = match[1].toLowerCase();
      const start = match.index;
      const end = start + match[0].length;
      const isOff =
        offFigures.has(key) || offFigures.has(key.replace(/^[a-z]+:/, ''));
      if (
        isOff &&
        !ranges.some((range) => start < range.end && range.start < end)
      ) {
        ranges.push({ start, end });
      }
    }
  }
  return ranges.sort((first, second) => first.start - second.start);
};

export const hideText = (
  source: string,
  ranges: HiddenText[] | undefined,
): string => {
  let output = '';
  let index = 0;
  for (const { start, end } of ranges ?? []) {
    if (end <= index) continue;
    output += source.slice(index, start) + HIDDEN.repeat(end - start);
    index = end;
  }
  return output + source.slice(index);
};

export const withoutHidden = (text: string): string =>
  text.replaceAll(HIDDEN, '');

// A line that holds nothing but marks is no line of the print.
export const isHiddenLine = (line: string): boolean =>
  line.includes(HIDDEN) && EMPTY_LINE_RE.test(withoutHidden(line));

const OPTION_MARK = /\[\[(?:option:[^\]\n]*|with|\/option)\]\]/;

export const hasOptionMark = (text: string): boolean => OPTION_MARK.test(text);

type Passage = ReturnType<typeof readOptionalPassages>['passages'][number];

const isInside = ({ start, end }: Passage, position: number): boolean =>
  start < position && position < end;

const nameOf = ({ group, passage }: Passage): string => `${group}/${passage}`;

// Next to an optional passage a co-author cannot have meant its inside: what
// they wrote would vanish when the group is switched. Such text goes to the
// outermost place that prints at the same point.
const outsidePassages = (
  source: string,
  hidden: HiddenText[],
  passages: Passage[],
  { start, text }: SourceSplice,
): number => {
  const depthAt = (position: number) =>
    passages.filter((passage) => isInside(passage, position)).length;
  let best = start;
  const look = (step: 'FORWARD' | 'BACK', space: RegExp) => {
    let position = start;
    for (;;) {
      const gap =
        step === 'FORWARD'
          ? (space.exec(source.slice(position))?.[0].length ?? 0)
          : -(space.exec(source.slice(0, position))?.[0].length ?? 0);
      const range = hidden.find((candidate) =>
        step === 'FORWARD'
          ? candidate.start <= position + gap && position + gap < candidate.end
          : candidate.start < position + gap && position + gap <= candidate.end,
      );
      if (range === undefined) return;
      position = step === 'FORWARD' ? range.end : range.start;
      if (depthAt(position) < depthAt(best)) best = position;
    }
  };
  const isParagraphAfter = text.startsWith('\n');
  const isParagraphBefore = text.endsWith('\n') && !isParagraphAfter;
  if (!isParagraphBefore)
    look('FORWARD', isParagraphAfter ? /^\s*/ : /^[ \t]*/);
  if (!isParagraphAfter) look('BACK', isParagraphBefore ? /\s*$/ : /[ \t]*$/);
  return best;
};

// What is left of a change when the text its co-author never saw stays.
const aroundHidden = (
  splice: SourceSplice,
  hidden: HiddenText[],
): SourceSplice[] => {
  const parts: SourceSplice[] = [];
  let { start } = splice;
  for (const range of hidden) {
    if (range.end <= start || range.start >= splice.end) continue;
    if (range.start > start) {
      parts.push({ ...splice, start, end: range.start, text: '' });
    }
    start = range.end;
  }
  if (start < splice.end || parts.length === 0) {
    parts.push({
      ...splice,
      start,
      end: Math.max(start, splice.end),
      text: '',
    });
  }
  parts[0] = { ...parts[0], text: withoutHidden(splice.text) };
  return parts;
};

const describePassages = (passages: Passage[]): string => {
  const names = [...new Set(passages.map(nameOf))].map((name) => `“${name}”`);
  return `the optional ${names.length === 1 ? 'passage' : 'passages'} ${names.join(' and ')}`;
};

const withNote = (item: ReviewItem, note: string): ReviewItem => ({
  ...item,
  detail: item.detail === undefined ? note : `${item.detail} ${note}`,
});

// The same change, with everything the file did not print left as it was.
export const keepHiddenText = (
  item: ReviewItem,
  sources: Record<string, string>,
  hiddenByKey: Record<string, HiddenText[]> | undefined,
): ReviewItem => {
  const touched = item.splices.filter(
    ({ key }) => (hiddenByKey?.[key] ?? []).length > 0,
  );
  if (touched.length === 0) return item;
  const passagesOf = (key: string) =>
    readOptionalPassages(sources[key]).passages;
  const isOverHidden = ({ key, start, end }: SourceSplice): boolean =>
    (hiddenByKey?.[key] ?? []).some(
      (range) => range.start < end && start < range.end,
    );

  if (item.kind === 'MOVED') {
    const passagesAt = ({ key, start, end }: SourceSplice) =>
      passagesOf(key).filter(
        (passage) => passage.start < end && start < passage.end,
      );
    const places = new Set(
      item.splices.map((splice) =>
        passagesOf(splice.key)
          .filter((passage) => isInside(passage, splice.start))
          .map(({ start }) => `${splice.key}/${start}`)
          .join(' '),
      ),
    );
    if (places.size < 2 && !item.splices.some(isOverHidden)) return item;
    return withNote(
      { ...item, kind: 'UNPLACED', splices: [] },
      `It goes in or out of ${describePassages(item.splices.flatMap(passagesAt))}, whose other wording is not in the file. Move it in the paper yourself.`,
    );
  }

  let hasKept = false;
  let hasStepped = false;
  const inside: Passage[] = [];
  const splices = item.splices.flatMap((splice): SourceSplice[] => {
    const source = sources[splice.key];
    const hidden = hiddenByKey?.[splice.key] ?? [];
    if (hidden.length === 0) return [splice];
    const passages = passagesOf(splice.key);
    if (splice.start === splice.end) {
      const at = outsidePassages(source, hidden, passages, splice);
      if (at !== splice.start) hasStepped = true;
      inside.push(...passages.filter((passage) => isInside(passage, at)));
      return [
        { ...splice, start: at, end: at, text: withoutHidden(splice.text) },
      ];
    }
    inside.push(
      ...passages.filter(
        (passage) => passage.start < splice.end && splice.start < passage.end,
      ),
    );
    if (!isOverHidden(splice)) {
      return [{ ...splice, text: withoutHidden(splice.text) }];
    }
    hasKept = true;
    return aroundHidden(splice, hidden);
  });
  const next = {
    ...item,
    splices,
    ...(item.caution === undefined && (hasKept || hasStepped)
      ? { caution: { kind: 'OPTIONAL' as const } }
      : {}),
  };
  if (hasStepped) {
    return withNote(
      next,
      'This is at the edge of an optional passage. It goes outside, so that it prints whether the passage is on or off.',
    );
  }
  if (inside.length === 0) return next;
  return withNote(
    next,
    hasKept
      ? `This touches ${describePassages(inside)}. Its marks and its other wording were not in the file, so they stay as they are.`
      : `This is inside ${describePassages(inside)}. Only the wording that was printed changes.`,
  );
};
