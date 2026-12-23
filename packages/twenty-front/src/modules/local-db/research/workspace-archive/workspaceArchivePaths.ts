const MAXIMUM_SLUG_LENGTH = 48;

export const archiveSlug = (value: unknown, fallback: string): string => {
  const slug = (typeof value === 'string' ? value : '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAXIMUM_SLUG_LENGTH)
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : fallback;
};

const fullIdSlug = (id: string): string =>
  id.toLowerCase().replace(/[^a-z0-9]+/g, '-');

// Names keep the start of the record's id, so two papers with one title stay
// apart and a file is still readable. A clash falls back to the whole id.
export const allocateArchiveNames = (
  entries: { id: string; label: unknown }[],
  fallback: string,
): Map<string, string> => {
  const names = new Map<string, string>();
  const taken = new Set<string>();
  const claim = (id: string, name: string): boolean => {
    if (taken.has(name)) return false;
    taken.add(name);
    names.set(id, name);
    return true;
  };
  for (const { id, label } of [...entries].sort((first, second) =>
    first.id < second.id ? -1 : 1,
  )) {
    const slug = archiveSlug(label, fallback);
    const idSlug = fullIdSlug(id);
    if (claim(id, `${slug}-${idSlug.replace(/-/g, '').slice(0, 8)}`)) continue;
    let attempt = `${slug}-${idSlug}`;
    while (!claim(id, attempt)) attempt = `${attempt}-2`;
  }
  return names;
};

const UNSAFE_NAME = /^(?:\.{1,2}|)$/;

// Paths are only ever compared with the manifest, but the archive is also
// unpacked by hand, so one that could leave its folder is refused outright.
export const isSafeArchivePath = (path: string): boolean => {
  const name = path.endsWith('/') ? path.slice(0, -1) : path;
  return (
    name.length > 0 &&
    name.length <= 1024 &&
    // oxlint-disable-next-line no-control-regex
    !/[\\\u0000-\u001f\u007f:]/.test(name) &&
    !name.split('/').some((part) => UNSAFE_NAME.test(part))
  );
};
