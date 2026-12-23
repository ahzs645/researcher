import { ResearchHistoryError } from './researchHistoryErrors';
import { type ContentHash } from './researchHistoryTypes';

const canonicalize = (value: unknown): unknown => {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) =>
      item === undefined ? null : canonicalize(item),
    );
  }
  if (typeof (value as { toJSON?: unknown }).toJSON === 'function') {
    return (value as { toJSON: () => unknown }).toJSON();
  }
  // Integer-like keys are always enumerated first, in number order, so the
  // result is stable whatever order the keys were written in.
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([first], [second]) => (first < second ? -1 : 1))
      .map(([key, item]) => [key, canonicalize(item)]),
  );
};

// Equal content gives equal text: keys are sorted and unset fields left out.
export const canonicalJson = (value: unknown): string =>
  JSON.stringify(canonicalize(value));

export const hashBytes = async (bytes: Uint8Array): Promise<ContentHash> => {
  const subtle = globalThis.crypto?.subtle;
  if (subtle === undefined) {
    throw new ResearchHistoryError(
      'HASHING_UNAVAILABLE',
      'Paper history needs a secure page. Open this site over https or on localhost.',
    );
  }
  const digest = await subtle.digest('SHA-256', bytes as BufferSource);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
};

export const hashText = (text: string): Promise<ContentHash> =>
  hashBytes(new TextEncoder().encode(text));
