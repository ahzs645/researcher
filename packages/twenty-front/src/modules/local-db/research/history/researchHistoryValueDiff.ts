import { canonicalJson } from './researchHistoryHash';

const LONGEST_VALUE = 90;

export const humanizeKey = (key: string): string => {
  const words = key
    .replace(/[_\s-]+/g, ' ')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const isPlainObject = (
  value: unknown,
): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isEmptyValue = (value: unknown): boolean =>
  value === undefined || value === null || value === '';

export const describeValue = (value: unknown): string => {
  if (isEmptyValue(value)) return 'not set';
  if (value === true) return 'yes';
  if (value === false) return 'no';
  const text = typeof value === 'string' ? value : canonicalJson(value);
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > LONGEST_VALUE
    ? `${line.slice(0, LONGEST_VALUE)}…`
    : line;
};

const parseNestedJson = (value: unknown): unknown => {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

export type SettingChange = { path: string[]; before: unknown; after: unknown };

// The settings that differ between two values, however deep they are and
// whether or not a level is stored as JSON text.
export const listSettingChanges = (
  before: unknown,
  after: unknown,
  path: string[] = [],
): SettingChange[] => {
  const first = parseNestedJson(before);
  const second = parseNestedJson(after);
  if (canonicalJson(first ?? null) === canonicalJson(second ?? null)) return [];
  if (isEmptyValue(first) && isEmptyValue(second)) return [];
  const firstIsGroup = isPlainObject(first);
  const secondIsGroup = isPlainObject(second);
  if (
    (firstIsGroup || secondIsGroup) &&
    (firstIsGroup || isEmptyValue(first)) &&
    (secondIsGroup || isEmptyValue(second))
  ) {
    const firstGroup = firstIsGroup ? first : {};
    const secondGroup = secondIsGroup ? second : {};
    const keys = [
      ...new Set([...Object.keys(firstGroup), ...Object.keys(secondGroup)]),
    ];
    return keys.flatMap((key) =>
      listSettingChanges(firstGroup[key], secondGroup[key], [...path, key]),
    );
  }
  return [{ path, before: first, after: second }];
};
