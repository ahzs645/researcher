import { TextDecoder, TextEncoder } from 'util';

import { strFromU8, unzipSync } from 'fflate';

import { buildManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import { exportManuscriptToDocxBlob } from '@/local-db/research/manuscript/manuscriptDocxExport';
import {
  type FigureLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

// BlockNote ships browser modules Jest cannot load. These stand-ins keep its
// contract (one mapping per block, one run per styled text) and hand the result
// to the real `docx` package, so the XML asserted here is what Word opens.
jest.mock('@blocknote/core', () => {
  const parse = (markdown: string) =>
    markdown
      .split(/\n{2,}/)
      .filter((part) => part.trim().length > 0)
      .map((part) => {
        const heading = /^(#+) (.*)$/.exec(part);
        const content = [
          { type: 'text', text: heading?.[2] ?? part, styles: {} },
        ];
        return heading === null
          ? { type: 'paragraph', props: {}, content }
          : { type: 'heading', props: { level: heading[1].length }, content };
      });
  const asInline = (content: unknown) =>
    typeof content === 'string'
      ? [{ type: 'text', text: content, styles: {} }]
      : content;
  return {
    BlockNoteSchema: { create: (options: unknown) => options },
    BlockNoteEditor: {
      create: () => {
        const editor = {
          document: [] as unknown[],
          schema: {},
          tryParseMarkdownToBlocks: parse,
          replaceBlocks: (_current: unknown[], next: any[]) => {
            editor.document = next.map((block) => ({
              ...block,
              props: { textColor: 'default', ...block.props },
              content: asInline(block.content),
            }));
          },
        };
        return editor;
      },
    },
    createPageBreakBlockSpec: () => ({}),
    defaultBlockSpecs: {},
    mapTableCell: (cell: unknown) => cell,
  };
});

jest.mock('@blocknote/xl-docx-exporter', () => {
  const docx = jest.requireActual('docx');
  return {
    docxDefaultSchemaMappings: { blockMapping: {} },
    DOCXExporter: class {
      options = {};
      constructor(
        _schema: unknown,
        private mappings: any,
      ) {}
      mapStyles() {
        return [];
      }
      transformStyledText({ text }: { text: string }) {
        return new docx.TextRun({ text });
      }
      async toBlob(blocks: any[], options: any) {
        const children = await Promise.all(
          blocks.map((block) =>
            this.mappings.blockMapping[block.type](block, this),
          ),
        );
        const document = new docx.Document({
          ...options.documentOptions,
          sections: [{ ...options.sectionOptions, children: children.flat() }],
        });
        return docx.Packer.toBuffer(document);
      }
    },
  };
});

Object.assign(globalThis, { TextDecoder, TextEncoder });

const exportXml = async ({
  sections = [],
  figures = [],
  name = 'Paper',
  style = {},
}: {
  sections?: SectionLike[];
  figures?: FigureLike[];
  name?: string;
  style?: Record<string, unknown>;
}) => {
  const file = (await exportManuscriptToDocxBlob(
    buildManuscriptBundle({
      manuscript: { id: 'paper', name },
      style: { profileKey: 'copernicus-publications', ...style },
      sections,
      figures,
      references: [],
    }),
  )) as unknown as Uint8Array;
  return strFromU8(unzipSync(new Uint8Array(file))['word/document.xml']);
};

const paragraphs = (xml: string) =>
  [...xml.matchAll(/<w:p>[\s\S]*?<\/w:p>/g)].map(([paragraph]) => ({
    style: /<w:pStyle w:val="([^"]+)"/.exec(paragraph)?.[1],
    text: [...paragraph.matchAll(/<[wm]:t(?:\s[^>]*)?>([^<]*)</g)]
      .map((match) => match[1])
      .join(''),
    xml: paragraph,
  }));

describe('Word export', () => {
  it('writes inline maths as an equation wherever it stands', async () => {
    const xml = await exportXml({
      name: 'Loading $\\tau$ of filters',
      sections: [
        {
          id: 'abstract',
          name: 'Abstract',
          sectionType: 'ABSTRACT',
          content: 'A limit $\\tau_\\infty$ appears.',
        },
        {
          id: 'results',
          name: 'Limit $\\tau_\\infty$',
          content: 'Priced at $5 and $10.\n\n[[asset:t1]]',
        },
      ],
      figures: [
        {
          id: 't1',
          refKey: 't1',
          name: 'Values',
          caption: 'Values of $\\tau_\\infty$',
          assetKind: 'TABLE',
          placement: 'MAIN',
          tableData: '| $\\tau_\\infty$ | n |\n| --- | --- |\n| 2 | $x_i$ |',
        },
      ],
    });

    expect(xml).not.toMatch(/\\tau|\$\\|_i\b/);
    expect(xml.match(/<m:oMath>/g)).toHaveLength(6);
    expect(xml).toContain('Priced at $5 and $10.');
    expect(xml).toMatch(/<m:sSub>.*?τ.*?<m:sub>.*?∞/);
  });

  it('gives sections and subsections their own heading style and number', async () => {
    const xml = await exportXml({
      style: { sectionNumbering: true },
      sections: [
        {
          id: 'methods',
          name: 'Methods',
          sectionType: 'METHODS',
          placement: 'MAIN',
          content: '## Data\n\nText.\n\n### Sites\n\nText.',
        },
        {
          id: 'checks',
          name: 'Further checks',
          placement: 'SUPPLEMENT',
          content: '## Years\n\nText.',
        },
      ],
    });

    expect(
      paragraphs(xml)
        .filter(({ style }) => style !== undefined)
        .map(({ style, text }) => [style, text]),
    ).toEqual([
      ['Title', 'Paper'],
      ['Heading1', '1 Methods'],
      ['Heading2', '1.1 Data'],
      ['Heading3', '1.1.1 Sites'],
      ['Heading1', 'Supplementary Material'],
      ['Heading1', 'S1 Further checks'],
      ['Heading2', 'S1.1 Years'],
    ]);
  });

  it('raises and lowers text stored as sup and sub', async () => {
    const xml = await exportXml({
      sections: [
        {
          id: 'a',
          name: 'Units',
          content: 'm<sup>−2</sup> and CO<sub>2</sub>',
        },
      ],
    });

    expect(xml).toMatch(/w:val="superscript"[^§]*?−2/);
    expect(xml).toMatch(/w:val="subscript"[^§]*?>2</);
    expect(xml).not.toContain('&lt;su');
  });

  it('puts the number of a tagged equation at the margin', async () => {
    const xml = await exportXml({
      sections: [{ id: 'a', name: 'Curve', content: '$$y = x \\tag{7}$$' }],
    });
    const equation = paragraphs(xml).find(({ xml: source }) =>
      source.includes('<m:oMath>'),
    );

    expect(equation?.text).toBe('y = x(7)');
  });
});
