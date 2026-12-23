import { TextDecoder, TextEncoder } from 'util';

import { strFromU8, unzipSync } from 'fflate';

import { buildManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import { exportManuscriptToDocxBlob } from '@/local-db/research/manuscript/manuscriptDocxExport';
import {
  parseWordDocument,
  parseWordStyleDefinitions,
} from '@/local-db/research/manuscript/manuscriptDocImport';
import { parseWordNumbering } from '@/local-db/research/manuscript/manuscriptWordLists';
import { prepareManuscriptImport } from '@/local-db/research/manuscript/manuscriptImportPrepare';
import {
  type FigureLike,
  type ReferenceLike,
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

const exportFile = async ({
  sections = [],
  figures = [],
  references = [],
  name = 'Paper',
  style = {},
}: {
  sections?: SectionLike[];
  figures?: FigureLike[];
  references?: ReferenceLike[];
  name?: string;
  style?: Record<string, unknown>;
}) => {
  const file = (await exportManuscriptToDocxBlob(
    buildManuscriptBundle({
      manuscript: { id: 'paper', name },
      style: { profileKey: 'copernicus-publications', ...style },
      sections,
      figures,
      references,
    }),
  )) as unknown as Uint8Array;
  return new Uint8Array(file);
};

const exportXml = async (options: Parameters<typeof exportFile>[0]) =>
  strFromU8(unzipSync(await exportFile(options))['word/document.xml']);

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

  it('keeps the line above a table with the table', async () => {
    const xml = await exportXml({
      sections: [
        {
          id: 'results',
          name: 'Results',
          sectionType: 'RESULTS',
          placement: 'MAIN',
          content: 'Text before.\n\n[[asset:tab:a]]\n\nText after.',
        },
      ],
      figures: [
        {
          id: 'a',
          name: 'Sites',
          caption: 'Sites.',
          assetKind: 'TABLE',
          refKey: 'tab:a',
          placement: 'MAIN',
          tableData: '| A |\n| --- |\n| 1 |',
        },
      ],
    });

    expect(
      paragraphs(xml)
        .filter(({ text }) => /^(?:Table 1|Text)/.test(text))
        .map(({ text, xml: paragraph }) => [
          text.slice(0, 7),
          paragraph.includes('<w:keepNext'),
        ]),
    ).toEqual([
      ['Text be', false],
      ['Table 1', true],
      ['Text af', false],
    ]);
  });
});

describe('reading our own Word export back', () => {
  it('finds the same sections, equations and scripts', async () => {
    const sections: SectionLike[] = [
      ['Abstract', 'ABSTRACT', 'FRONT_MATTER', 'What was found.'],
      [
        'Introduction',
        'INTRODUCTION',
        'MAIN',
        'Why $\\tau_{\\mathrm{abs}}$ matters at 10 m<sup>−3</sup>.',
      ],
      [
        'Data and methods',
        'METHODS',
        'MAIN',
        '## Filters\n\nEquation [#eq:loss] holds.\n\n[[asset:eq:loss]]\n\n### Handling\n\nWith care.',
      ],
      ['Data availability', 'DATA_AVAILABILITY', 'BACK_MATTER', 'On request.'],
      ['Origin of the curve', 'APPENDIX', 'SUPPLEMENT', 'Derived here.'],
    ].map(([name, sectionType, placement, content], orderIndex) => ({
      id: `section-${orderIndex}`,
      name,
      sectionType,
      placement,
      content,
      orderIndex,
      includeInExport: true,
    }));
    const file = await exportFile({
      name: 'Loss of soot',
      sections,
      figures: [
        {
          id: 'loss',
          name: 'Loss',
          assetKind: 'EQUATION',
          refKey: 'eq:loss',
          equationLatex: '\\frac{a}{b}=c',
          placement: 'MAIN',
        },
      ],
    });

    const entries = unzipSync(file);
    const partText = (name: string) => strFromU8(entries[`word/${name}.xml`]);
    const document = parseWordDocument(partText('document'), {
      styles: parseWordStyleDefinitions(partText('styles')),
      numbering: parseWordNumbering(partText('numbering')),
    });
    const prepared = prepareManuscriptImport(document, true);

    expect(document.title).toBe('Loss of soot');
    expect(
      prepared.sections.map(({ name, level, placement, content }) => [
        name,
        level,
        placement,
        content,
      ]),
    ).toEqual([
      ['Abstract', 1, 'FRONT_MATTER', 'What was found.'],
      [
        'Introduction',
        1,
        'MAIN',
        'Why $\\tau_{\\mathrm{abs}}$ matters at 10 m<sup>−3</sup>.',
      ],
      ['Data and methods', 1, 'MAIN', ''],
      [
        'Filters',
        2,
        'MAIN',
        'Equation [#imported-equation-1] holds.\n[[asset:imported-equation-1]]',
      ],
      ['Handling', 3, 'MAIN', 'With care.'],
      ['Data availability', 1, 'BACK_MATTER', 'On request.'],
      ['Origin of the curve', 1, 'SUPPLEMENT', 'Derived here.'],
    ]);
    expect(prepared.figures).toEqual([
      expect.objectContaining({
        assetKind: 'EQUATION',
        equationLatex: '\\frac{a}{b}=c',
      }),
    ]);
  });

  it('keeps a citation that is part of a sentence linked', async () => {
    const references = [
      ['moss', 'Moss, A.; Reed, B.; Fern, C.', 1984, 'Lichens'],
      ['birch', 'Birch, D.; Alder, E.', 1994, 'Bark'],
    ].map(([citationKey, authors, year, name]) => ({
      id: String(citationKey),
      citationKey: String(citationKey),
      authors: String(authors),
      year: Number(year),
      name: String(name),
      containerTitle: 'Journal of Trees',
      cslType: 'ARTICLE_JOURNAL',
    }));
    const exportText = async (
      content: string,
      paperReferences: ReferenceLike[],
    ) => {
      const file = await exportFile({
        style: { citationStyleId: 'copernicus-publications' },
        sections: [
          { id: 'one', name: 'Introduction', placement: 'MAIN', content },
        ],
        references: paperReferences,
      });
      return strFromU8(unzipSync(file)['word/document.xml']);
    };
    const printed = 'As Moss et al. (1984) and Birch and Alder (1994) found.';

    const xml = await exportText('As @moss and @birch found.', references);
    expect(paragraphs(xml).map(({ text }) => text)).toContain(printed);

    const prepared = prepareManuscriptImport(parseWordDocument(xml), true);
    const [introduction] = prepared.sections;
    expect(prepared.references).toHaveLength(2);
    expect(prepared.linkedCount).toBe(2);
    expect(introduction.content).not.toContain('(1984)');
    // It prints the same again from the file that came back.
    expect(
      paragraphs(
        await exportText(
          introduction.content,
          prepared.references.map((reference, index) => ({
            ...reference,
            id: `r${index}`,
          })),
        ),
      ).map(({ text }) => text),
    ).toContain(printed);
  });

  it('finds the header row of a table and the figures its caption names', async () => {
    const file = await exportFile({
      sections: [
        {
          id: 'results',
          name: 'Results',
          sectionType: 'RESULTS',
          placement: 'MAIN',
          content: '[[asset:tab:a]]\n\nThen.\n\n[[asset:tab:b]]',
        },
      ],
      figures: ['a', 'b'].map((id, orderIndex) => ({
        id,
        name: id,
        caption: id === 'a' ? 'Sites.' : 'Sites of [#tab:a] again.',
        assetKind: 'TABLE',
        refKey: `tab:${id}`,
        placement: 'MAIN',
        orderIndex,
        tableData:
          '| Site | Loss |\n| --- | --- |\n| Delhi | 1 |\n| Dhaka | 2 |\n| Jaipur | 3 |',
      })),
    });
    const entries = unzipSync(file);
    const partText = (name: string) => strFromU8(entries[`word/${name}.xml`]);
    const { figures } = prepareManuscriptImport(
      parseWordDocument(partText('document'), {
        styles: parseWordStyleDefinitions(partText('styles')),
      }),
      true,
    );

    expect(
      figures.map(({ tableData }) => tableData?.split('\n').slice(0, 2)),
    ).toEqual([
      ['| Site | Loss |', '| --- | --- |'],
      ['| Site | Loss |', '| --- | --- |'],
    ]);
    expect(figures[1].caption).toBe(`Sites of [#${figures[0].refKey}] again.`);
  });
});
