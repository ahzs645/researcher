import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { readWordReview } from 'document-kit/word-review';

import {
  buildManuscriptBundle,
  type BuildBundleInput,
} from '@/local-db/research/manuscript/manuscriptAssembly';

import { buildReviewItems } from '@/local-db/research/word-review/reviewItems';
import { applySplices } from '@/local-db/research/word-review/sourceSplices';
import { markWordFile } from '@/local-db/research/word-review/wordReviewExport';
import {
  type ReviewItem,
  type SentCopy,
} from '@/local-db/research/word-review/wordReviewTypes';

export const INTRODUCTION = [
  'Snow holds **metals** from the air [@lee2019]. Cities add more of them each year.',
  'The mean was {{mean_zinc}} mg in [#zinc]. See [#map] for the sites.',
  '- the first site\n- the second site',
].join('\n\n');

export const METHODS = [
  'We used $x^2$ here for every sample.',
  '[[asset:map]]',
  'Samples stayed cold. They were filtered twice.',
  '[[asset:zinc]]',
].join('\n\n');

export const paper: BuildBundleInput = {
  manuscript: { id: 'paper', name: 'Metals in made-up snow' },
  style: {
    name: 'Plain',
    citationMode: 'AUTHOR_DATE',
    figureLabelFormat: 'Figure {n}',
    tableLabelFormat: 'Table {n}',
  },
  authors: 'Moss, A.',
  sections: [
    {
      id: 'intro',
      name: 'Introduction',
      sectionType: 'INTRODUCTION',
      placement: 'MAIN',
      orderIndex: 0,
      content: INTRODUCTION,
    },
    {
      id: 'methods',
      name: 'Methods',
      sectionType: 'METHODS',
      placement: 'MAIN',
      orderIndex: 1,
      content: METHODS,
    },
  ],
  figures: [
    {
      id: 'map-id',
      refKey: 'map',
      name: 'Map',
      caption: 'Map of the sites.',
      assetKind: 'FIGURE',
      placement: 'MAIN',
      sectionId: 'methods',
      imageUrl: 'data:image/png;base64,AAAA',
      imageSource: 'URL',
    },
    {
      id: 'zinc-id',
      refKey: 'zinc',
      name: 'Zinc',
      caption: 'Zinc by site.',
      assetKind: 'TABLE',
      placement: 'MAIN',
      sectionId: 'methods',
      tableData: '| Site | Zinc |\n| --- | --- |\n| North | 3 |\n| South | 4 |',
    },
  ],
  references: [
    {
      id: 'lee',
      citationKey: 'lee2019',
      name: 'City snow',
      authors: 'Lee, J.',
      year: 2019,
      containerTitle: 'Snow Letters',
    },
  ],
};

export const run = (text: string, properties = ''): string =>
  `<w:r>${properties === '' ? '' : `<w:rPr>${properties}</w:rPr>`}<w:t xml:space="preserve">${text}</w:t></w:r>`;

const paragraph = (content: string, properties = ''): string =>
  `<w:p>${properties === '' ? '' : `<w:pPr>${properties}</w:pPr>`}${content}</w:p>`;

const heading = (text: string) =>
  paragraph(run(text), '<w:pStyle w:val="Heading1"/>');

const item = (text: string) =>
  paragraph(
    run(text),
    '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>',
  );

const cell = (text: string) => `<w:tc>${paragraph(run(text))}</w:tc>`;

const EQUATION =
  '<m:oMath><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:oMath>';

// The paper as the export prints it, in the words of a Word file.
const PRINTED = [
  paragraph(run('Metals in made-up snow')),
  paragraph(run('Moss, A.')),
  heading('1 Introduction'),
  paragraph(
    [
      run('Snow holds '),
      run('metals', '<w:b/>'),
      run(' from the air (Lee, 2019). Cities add more of them each year.'),
    ].join(''),
  ),
  paragraph(run('The mean was 3.2 mg in Table 1. See Figure 1 for the sites.')),
  item('the first site'),
  item('the second site'),
  heading('2 Methods'),
  paragraph(`${run('We used ')}${EQUATION}${run(' here for every sample.')}`),
  paragraph(run('Figure 1. Map of the sites.')),
  paragraph(run('Samples stayed cold. They were filtered twice.')),
  paragraph(run('Table 1. Zinc by site.')),
  `<w:tbl><w:tr>${cell('Site')}${cell('Zinc')}</w:tr><w:tr>${cell('North')}${cell('3')}</w:tr><w:tr>${cell('South')}${cell('4')}</w:tr></w:tbl>`,
  heading('References'),
  paragraph(run('Lee, J. (2019). City snow. Snow Letters.')),
].join('');

const NAMESPACES = [
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"',
].join(' ');

const RELATIONSHIPS =
  'http://schemas.openxmlformats.org/package/2006/relationships';
const OFFICE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export const printPaper = (body = PRINTED): Uint8Array<ArrayBuffer> =>
  zipSync(
    Object.fromEntries(
      Object.entries({
        '[Content_Types].xml':
          '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        '_rels/.rels': `<?xml version="1.0"?><Relationships xmlns="${RELATIONSHIPS}"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`,
        'word/document.xml': `<?xml version="1.0"?><w:document ${NAMESPACES}><w:body>${body}</w:body></w:document>`,
      }).map(([name, text]) => [name, strToU8(text)]),
    ),
  ) as Uint8Array<ArrayBuffer>;

export type SentPaper = { file: Uint8Array; sentCopy: SentCopy };

export const sendPaper = async (
  input: BuildBundleInput = paper,
  options: Partial<Parameters<typeof markWordFile>[0]> = {},
): Promise<SentPaper> => {
  const { file, sentCopy } = await markWordFile({
    file: new Blob([printPaper()]),
    bundle: buildManuscriptBundle(input),
    fileName: 'paper.docx',
    savePointId: 'point-1',
    now: () => new Date('2026-03-01T09:00:00Z'),
    ...options,
  });
  return { file: new Uint8Array(await file.arrayBuffer()), sentCopy };
};

// A co-author's edit, made in the file's own XML.
export const editFile = (
  file: Uint8Array,
  edits: Array<[string, string]>,
  part = 'word/document.xml',
): Uint8Array => {
  const parts = unzipSync(file);
  let xml = strFromU8(parts[part]);
  for (const [from, to] of edits) {
    if (!xml.includes(from)) {
      throw new Error(`The file does not hold ${from} in ${xml}`);
    }
    xml = xml.replace(from, () => to);
  }
  return zipSync({ ...parts, [part]: strToU8(xml) });
};

const stamp = (author: string) =>
  `w:id="900" w:author="${author}" w:date="2026-03-02T10:00:00Z"`;

export const paragraphXml = (file: Uint8Array, text: string): string => {
  const xml = strFromU8(unzipSync(file)['word/document.xml']);
  const found = xml
    .match(/<w:p>.*?<\/w:p>|<w:p .*?<\/w:p>/gs)
    ?.find((paragraph) => paragraph.includes(text));
  if (found === undefined) throw new Error(`No paragraph holds ${text}`);
  return found;
};

export const inserted = (content: string, author = 'Robin Vale') =>
  `<w:ins ${stamp(author)}>${content}</w:ins>`;

export const deleted = (text: string, author = 'Robin Vale', properties = '') =>
  `<w:del ${stamp(author)}><w:r>${properties === '' ? '' : `<w:rPr>${properties}</w:rPr>`}<w:delText xml:space="preserve">${text}</w:delText></w:r></w:del>`;

const commentXml = ({
  id,
  text,
  author = 'Robin Vale',
}: {
  id: number;
  text: string;
  author?: string;
}): string =>
  `<w:comment w:id="${id}" w:author="${author}" w:initials="RV" w:date="2026-03-02T10:00:00Z"><w:p>${run(text)}</w:p></w:comment>`;

// The comments of a file, added the way Word stores them.
export const withComments = (
  file: Uint8Array,
  comments: Array<{ id: number; text: string; author?: string }>,
): Uint8Array => {
  const parts = unzipSync(file);
  const relationships = 'word/_rels/document.xml.rels';
  const before =
    parts[relationships] === undefined
      ? '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>'
      : strFromU8(parts[relationships]);
  return zipSync({
    ...parts,
    [relationships]: strToU8(
      before.replace(
        '</Relationships>',
        '<Relationship Id="rId90" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/></Relationships>',
      ),
    ),
    'word/comments.xml': strToU8(
      `<?xml version="1.0"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${comments.map(commentXml).join('')}</w:comments>`,
    ),
  });
};

// Text inside a run, cut open so that an edit can go in between.
export const cut = (before: string, middle: string, after: string): string =>
  `${before}</w:t></w:r>${middle}<w:r><w:t xml:space="preserve">${after}`;

export const reviewOf = (sent: SentPaper, file: Uint8Array): ReviewItem[] =>
  buildReviewItems(readWordReview(file), sent.sentCopy);

export const applied = (
  { sentCopy }: SentPaper,
  items: ReviewItem[],
  key = 'manuscriptSection/intro/content',
): string =>
  applySplices(
    sentCopy.sources[key],
    items.flatMap(({ splices }) =>
      splices.filter((splice) => splice.key === key),
    ),
  );
