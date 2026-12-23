import { strFromU8, unzipSync } from 'fflate';

import { WORD_NAMESPACE } from './markup/wordPackage';

// The text of a review that came as a file. A PDF is not read here: its lines
// arrive cut up, and copying the text out of a PDF viewer does better.

const wordText = (bytes: Uint8Array): string => {
  const document = new DOMParser().parseFromString(
    strFromU8(unzipSync(bytes)['word/document.xml']),
    'application/xml',
  );
  return Array.from(document.getElementsByTagNameNS(WORD_NAMESPACE, 'p'))
    .map((paragraph) => {
      const text = Array.from(
        paragraph.getElementsByTagNameNS(WORD_NAMESPACE, '*'),
      )
        .map(({ localName, textContent }) =>
          localName === 't' ? textContent : localName === 'br' ? '\n' : '',
        )
        .join('');
      // Word does not store the number of a list item as text.
      return paragraph.getElementsByTagNameNS(WORD_NAMESPACE, 'numPr').length >
        0 && text.trim().length > 0
        ? `- ${text}`
        : text;
    })
    .join('\n');
};

export const readReviewFile = async (file: File): Promise<string> => {
  if (/\.docx$/i.test(file.name)) {
    return wordText(new Uint8Array(await file.arrayBuffer()));
  }
  if (/\.(txt|md)$/i.test(file.name)) return file.text();
  throw new Error('Only Word and text files can be read. Paste the text.');
};
