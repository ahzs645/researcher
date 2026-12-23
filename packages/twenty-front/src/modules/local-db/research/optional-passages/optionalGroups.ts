import { isNonEmptyString } from '@sniptt/guards';

// Groups of material that can be left out of a paper as one, such as
// everything about an instrument a supervisor has yet to decide on. Kept as
// JSON in the paper's `optionalGroups`.

export type OptionalGroup = {
  // What the text and the parts of the paper name it by.
  key: string;
  name: string;
  isOn: boolean;
};

export const GROUP_KEY_RE = /^[\w-]+$/;

export const groupKeyFromName = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const parseOptionalGroups = (
  stored: string | null | undefined,
): OptionalGroup[] => {
  if (!isNonEmptyString(stored)) return [];
  let entries: unknown;
  try {
    entries = JSON.parse(stored);
  } catch {
    return [];
  }
  if (!Array.isArray(entries)) return [];
  const seen = new Set<string>();
  return entries.flatMap((entry: Partial<OptionalGroup> | null) => {
    const key = entry?.key;
    if (typeof key !== 'string' || !GROUP_KEY_RE.test(key) || seen.has(key)) {
      return [];
    }
    seen.add(key);
    return [
      {
        key,
        name: isNonEmptyString(entry?.name?.trim())
          ? (entry?.name as string)
          : key,
        isOn: entry?.isOn === true,
      },
    ];
  });
};

export const serializeOptionalGroups = (groups: OptionalGroup[]): string =>
  groups.length === 0 ? '' : JSON.stringify(groups);
