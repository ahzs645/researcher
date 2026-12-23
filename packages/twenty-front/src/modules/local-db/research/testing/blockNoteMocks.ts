import type * as docxModule from 'docx';

// BlockNote ships browser modules Jest cannot load. These stand-ins keep its
// contract (one mapping per block, one run per styled text) and hand the
// result to the real `docx` package, so the XML a test reads is what Word
// opens. Use with jest.mock and requireActual.

type MockInline = { type: 'text'; text: string; styles: object };
type MockBlock = {
  type: string;
  props?: Record<string, unknown>;
  content?: unknown;
};

const parseMarkdown = (markdown: string): MockBlock[] =>
  markdown
    .split(/\n{2,}/)
    .filter((part) => part.trim().length > 0)
    .map((part) => {
      const heading = /^(#+) (.*)$/.exec(part);
      const content: MockInline[] = [
        { type: 'text', text: heading?.[2] ?? part, styles: {} },
      ];
      return heading === null
        ? { type: 'paragraph', props: {}, content }
        : { type: 'heading', props: { level: heading[1].length }, content };
    });

const asInline = (content: unknown): unknown =>
  typeof content === 'string'
    ? [{ type: 'text', text: content, styles: {} }]
    : content;

export const blockNoteCoreMock = () => ({
  BlockNoteSchema: { create: (options: unknown) => options },
  BlockNoteEditor: {
    create: () => {
      const editor = {
        document: [] as MockBlock[],
        schema: {},
        tryParseMarkdownToBlocks: parseMarkdown,
        replaceBlocks: (_current: MockBlock[], next: MockBlock[]) => {
          editor.document = next.map((block, index) => ({
            id: `block-${index}`,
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
});

type DocxModule = typeof docxModule;
type MockMapping = (block: MockBlock, exporter: unknown) => unknown;

export const docxExporterMock = (docx: DocxModule) => ({
  docxDefaultSchemaMappings: { blockMapping: {} },
  DOCXExporter: class {
    options = {};
    constructor(
      _schema: unknown,
      private mappings: { blockMapping: Record<string, MockMapping> },
    ) {}
    mapStyles() {
      return [];
    }
    resolveFile() {
      return Promise.resolve(new Blob([]));
    }
    transformStyledText({ text }: { text: string }) {
      return new docx.TextRun({ text });
    }
    async toBlob(
      blocks: MockBlock[],
      options: { documentOptions?: object; sectionOptions?: object },
    ) {
      const children = await Promise.all(
        blocks.map((block) =>
          this.mappings.blockMapping[block.type](block, this),
        ),
      );
      const document = new docx.Document({
        ...options.documentOptions,
        sections: [
          { ...options.sectionOptions, children: children.flat() as never },
        ],
      });
      const bytes = new Uint8Array(await docx.Packer.toBuffer(document));
      return new Blob([bytes.buffer]);
    }
  },
});
