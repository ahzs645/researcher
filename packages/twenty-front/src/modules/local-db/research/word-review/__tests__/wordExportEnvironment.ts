import { webcrypto } from 'node:crypto';
import { TextDecoder, TextEncoder } from 'node:util';

// What the Word exporter and the reader of returned files expect of a browser
// and jsdom lacks. Import it before either of them.
// Its bytes come from outside jsdom, whose own arrays the ZIP code looks for.
class OwnTextEncoder extends TextEncoder {
  encode(text?: string) {
    return new Uint8Array(super.encode(text));
  }
}

class BlobResponse {
  constructor(private readonly body: Blob) {}

  arrayBuffer() {
    return this.body.arrayBuffer();
  }
}

Object.assign(globalThis, {
  Response: BlobResponse,
  TextDecoder,
  TextEncoder: OwnTextEncoder,
  // The Word exporter fetches its fonts, which do not matter here.
  fetch: async () => ({
    blob: async () => new Blob(['font']),
    arrayBuffer: async () => new ArrayBuffer(8),
  }),
});
Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
Blob.prototype.arrayBuffer = function () {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(this);
  });
};
