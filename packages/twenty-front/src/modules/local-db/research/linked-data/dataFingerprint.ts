// A short sum of a text, to tell whether the data behind a chart or a number
// are still the ones it was made from. It is worked out while a page is drawn,
// so it cannot wait for the browser's own digest, and it guards nothing: the
// dataset's `contentHash` is the SHA-256 to quote.

// cyrb53, two 32-bit halves.
const sum = (text: string): string => {
  let high = 0xdeadbeef;
  let low = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    high = Math.imul(high ^ code, 2654435761);
    low = Math.imul(low ^ code, 1597334677);
  }
  high = Math.imul(high ^ (high >>> 16), 2246822507);
  high ^= Math.imul(low ^ (low >>> 13), 3266489909);
  low = Math.imul(low ^ (low >>> 16), 2246822507);
  low ^= Math.imul(high ^ (high >>> 13), 3266489909);
  return (4294967296 * (2097151 & low) + (high >>> 0)).toString(36);
};

const recent = new Map<string, string>();
const RECENT_COUNT = 64;

export const dataFingerprint = (text: string): string => {
  const known = recent.get(text);
  if (known !== undefined) return known;
  const fingerprint = `${text.length.toString(36)}-${sum(text)}`;
  if (recent.size >= RECENT_COUNT) {
    recent.delete(recent.keys().next().value as string);
  }
  recent.set(text, fingerprint);
  return fingerprint;
};

export const contentHashOf = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
};
