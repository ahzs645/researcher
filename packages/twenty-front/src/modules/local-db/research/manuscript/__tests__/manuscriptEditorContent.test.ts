import {
  citationClusterFromProp,
  citationClusterToProp,
  citationKeysFromProp,
  citationKeysToProp,
  manuscriptBlocksToMarkdown,
  manuscriptNodesToTokens,
  manuscriptTokensToNodes,
  markdownToManuscriptBlocks,
} from '@/local-db/research/manuscript/manuscriptEditorContent';

const TOKEN_HEAVY_MARKDOWN = [
  'Inline $E = mc^2$ mid-sentence and \\$5 stays money.',
  '',
  '$$\\int_0^1 x^2 \\, dx$$',
  '',
  'Multiple citations (see [@a2020]; [@b2021]) and [#fig:result].',
  '',
  'Keep [[asset:fig:result]] untouched, along with a lone $ marker.',
].join('\n');

type TestBlock = {
  children: TestBlock[];
  content: unknown[];
  props: Record<string, unknown>;
  type: string;
};

const testEditor = {
  tryParseMarkdownToBlocks: jest.fn((markdown: string): TestBlock[] =>
    markdown.split('\n\n').map((paragraph) => ({
      type: 'paragraph',
      props: {
        backgroundColor: 'default',
        textColor: 'default',
        textAlignment: 'left',
      },
      content: [{ type: 'text', text: paragraph, styles: {} }],
      children: [],
    })),
  ),
  blocksToMarkdownLossy: jest.fn((blocks: TestBlock[]): string =>
    blocks
      .map((block) => {
        if (!Array.isArray(block.content)) return '';
        return block.content
          .map((node) =>
            typeof node === 'object' &&
            node !== null &&
            'text' in node &&
            typeof node.text === 'string'
              ? node.text
              : '',
          )
          .join('');
      })
      .join('\n\n'),
  ),
};

describe('manuscript editor content', () => {
  it('converts tokens over plain block JSON and restores them exactly', () => {
    const blocks = [
      {
        id: 'paragraph-1',
        type: 'paragraph',
        props: {
          backgroundColor: 'default',
          textColor: 'default',
          textAlignment: 'left',
        },
        content: [
          {
            type: 'text',
            text: 'Value $x^2$ (see [@a2020]) [#fig:one] [[asset:fig:one]] \\$5 and lone $',
            styles: {},
          },
        ],
        children: [],
      },
      {
        id: 'equation-1',
        type: 'paragraph',
        props: {
          backgroundColor: 'default',
          textColor: 'default',
          textAlignment: 'left',
        },
        content: [{ type: 'text', text: '$$E = mc^2$$', styles: {} }],
        children: [],
      },
    ];

    const converted = manuscriptTokensToNodes(blocks);
    expect(converted[0].content).toEqual([
      { type: 'text', text: 'Value ', styles: {} },
      {
        type: 'inlineEquation',
        props: { latex: 'x^2' },
      },
      { type: 'text', text: ' (see ', styles: {} },
      { type: 'citation', props: { citationKey: 'a2020' } },
      { type: 'text', text: ') ', styles: {} },
      { type: 'crossRef', props: { refKey: 'fig:one' } },
      {
        type: 'text',
        text: ' [[asset:fig:one]] \\$5 and lone $',
        styles: {},
      },
    ]);
    expect(converted[1]).toMatchObject({
      type: 'displayEquation',
      props: { latex: 'E = mc^2' },
    });
    expect(manuscriptNodesToTokens(converted)).toEqual(blocks);
  });

  it('renders a standalone asset placement as a semantic editor block', () => {
    const block = {
      type: 'paragraph',
      props: {
        backgroundColor: 'default',
        textColor: 'default',
        textAlignment: 'left',
      },
      content: [{ type: 'text', text: '[[asset:study-workflow]]', styles: {} }],
      children: [],
    };

    const converted = manuscriptTokensToNodes([block]);

    expect(converted[0]).toMatchObject({
      type: 'assetPlacement',
      props: { refKey: 'study-workflow' },
    });
    expect(manuscriptNodesToTokens(converted)).toEqual([block]);
  });

  it('draws a mermaid fence as a diagram block and puts it back', () => {
    const block = {
      id: 'diagram-block',
      type: 'codeBlock',
      props: { language: 'mermaid' },
      content: [
        {
          type: 'text',
          text: 'flowchart TD\n  A[Collect] --> B[Digest]',
          styles: {},
        },
      ],
      children: [],
    };

    const converted = manuscriptTokensToNodes([block]);

    expect(converted[0]).toMatchObject({
      type: 'mermaidDiagram',
      props: { source: 'flowchart TD\n  A[Collect] --> B[Digest]' },
    });
    expect(manuscriptNodesToTokens(converted)).toEqual([block]);
  });

  it('leaves a code block in another language alone', () => {
    const block = {
      id: 'code-block',
      type: 'codeBlock',
      props: { language: 'python' },
      content: [{ type: 'text', text: 'print(1)', styles: {} }],
      children: [],
    };

    expect(manuscriptTokensToNodes([block])).toEqual([block]);
  });

  it('leaves an empty mermaid fence as a code block to keep typing in', () => {
    const block = {
      id: 'empty-block',
      type: 'codeBlock',
      props: { language: 'mermaid' },
      content: [{ type: 'text', text: '   ', styles: {} }],
      children: [],
    };

    expect(manuscriptTokensToNodes([block])).toEqual([block]);
  });

  it('round-trips token-heavy Markdown byte-for-byte through the editor adapter', () => {
    const blocks = markdownToManuscriptBlocks(testEditor, TOKEN_HEAVY_MARKDOWN);

    expect(manuscriptBlocksToMarkdown(testEditor, blocks)).toBe(
      TOKEN_HEAVY_MARKDOWN,
    );
    expect(testEditor.tryParseMarkdownToBlocks).toHaveBeenCalledTimes(1);
  });

  it('requires non-space inline math boundaries and a same-line closing dollar', () => {
    const blocks = [
      {
        type: 'paragraph',
        props: {},
        content: [
          {
            type: 'text',
            text: '$ spaced $ and $open only and $line\nbreak$',
            styles: {},
          },
        ],
        children: [],
      },
    ];

    expect(manuscriptTokensToNodes(blocks)).toEqual(blocks);
  });

  it('keeps code, styled, linked, and escaped tokens lossless', () => {
    const blocks = [
      {
        type: 'paragraph',
        props: {},
        content: [
          {
            type: 'text',
            text: '[@literal] and $cash$',
            styles: { code: true },
          },
        ],
        children: [],
      },
      {
        type: 'paragraph',
        props: {},
        content: [{ type: 'text', text: '\\[@escaped] and \\$5', styles: {} }],
        children: [],
      },
      {
        type: 'paragraph',
        props: {},
        content: [
          { type: 'text', text: 'see [@a] now', styles: { bold: true } },
          { type: 'text', text: '[#fig:a]', styles: { italic: true } },
          { type: 'text', text: '$x$', styles: { strike: true } },
        ],
        children: [],
      },
      {
        type: 'paragraph',
        props: {},
        content: [
          {
            type: 'link',
            href: 'https://example.com',
            content: [
              { type: 'text', text: 'see [@a] and [#fig:a]', styles: {} },
            ],
          },
        ],
        children: [],
      },
      {
        type: 'paragraph',
        props: {},
        content: [{ type: 'text', text: '[@a; @b][@c; @d]', styles: {} }],
        children: [],
      },
      {
        type: 'paragraph',
        props: {},
        content: [{ type: 'text', text: '[@a][#fig:x]$x$', styles: {} }],
        children: [],
      },
      {
        type: 'codeBlock',
        props: { language: 'text' },
        content: [
          { type: 'text', text: '[@literal] and $not-math$', styles: {} },
        ],
        children: [],
      },
    ];

    const converted = manuscriptTokensToNodes(blocks);

    expect(converted.slice(0, 4)).toEqual(blocks.slice(0, 4));
    expect(converted[4].content).toEqual([
      { type: 'citation', props: { citationKey: 'a; b' } },
      { type: 'citation', props: { citationKey: 'c; d' } },
    ]);
    expect(converted[5].content).toEqual([
      { type: 'citation', props: { citationKey: 'a' } },
      { type: 'crossRef', props: { refKey: 'fig:x' } },
      { type: 'inlineEquation', props: { latex: 'x' } },
    ]);
    expect(converted[6]).toEqual(blocks[6]);
    expect(manuscriptNodesToTokens(converted)).toEqual(blocks);
  });

  it('turns a multi-key citation cluster into one node and back', () => {
    const blocks = [
      {
        type: 'paragraph',
        props: {},
        content: [
          {
            type: 'text',
            text: 'Air quality worsens [@li2017; @manisalidis2020; @pehoiu2008] here.',
            styles: {},
          },
        ],
        children: [],
      },
    ];

    const converted = manuscriptTokensToNodes(blocks);

    expect(converted[0].content).toEqual([
      { type: 'text', text: 'Air quality worsens ', styles: {} },
      {
        type: 'citation',
        props: { citationKey: 'li2017; manisalidis2020; pehoiu2008' },
      },
      { type: 'text', text: ' here.', styles: {} },
    ]);
    expect(manuscriptNodesToTokens(converted)).toEqual(blocks);
  });

  it('normalizes clusters, preserves locators, and leaves malformed forms as text', () => {
    const blocks = [
      {
        type: 'paragraph',
        props: {},
        content: [
          {
            type: 'text',
            text: '[@a;@b] but [@a, p. 33] and [@a; b] stay text',
            styles: {},
          },
        ],
        children: [],
      },
    ];

    const converted = manuscriptTokensToNodes(blocks);

    expect(converted[0].content).toEqual([
      { type: 'citation', props: { citationKey: 'a; b' } },
      {
        type: 'text',
        text: ' but ',
        styles: {},
      },
      {
        type: 'citation',
        props: {
          citationKey:
            '__citation_cluster__:[{"citationKey":"a","locator":"p. 33","prefix":"","suffix":"","suppressAuthor":false}]',
        },
      },
      { type: 'text', text: ' and [@a; b] stay text', styles: {} },
    ]);
    expect(manuscriptNodesToTokens(converted)).toEqual([
      {
        ...blocks[0],
        content: [
          {
            type: 'text',
            text: '[@a; @b] but [@a, p. 33] and [@a; b] stay text',
            styles: {},
          },
        ],
      },
    ]);
  });

  it('splits and rejoins cluster keys through the prop helpers', () => {
    expect(citationKeysFromProp('li2017; manisalidis2020')).toEqual([
      'li2017',
      'manisalidis2020',
    ]);
    expect(citationKeysFromProp('@li2017;@manisalidis2020')).toEqual([
      'li2017',
      'manisalidis2020',
    ]);
    const structured = citationClusterToProp([
      {
        citationKey: 'li2017',
        prefix: 'see',
        locator: 'p. 42',
        suffix: 'emphasis added',
        suppressAuthor: true,
      },
    ]);
    expect(citationClusterFromProp(structured)).toEqual([
      {
        citationKey: 'li2017',
        prefix: 'see',
        locator: 'p. 42',
        suffix: 'emphasis added',
        suppressAuthor: true,
      },
    ]);
    expect(citationKeysFromProp('')).toEqual([]);
    expect(citationKeysToProp(['li2017', 'manisalidis2020'])).toBe(
      'li2017; manisalidis2020',
    );
  });

  it('restores escaped citation and dollar literals through the adapter', () => {
    const markdown = `Escaped \\[@escaped] and \\$5. Keep ${String.fromCodePoint(
      0x2063,
    )} too.`;

    expect(
      manuscriptBlocksToMarkdown(
        testEditor,
        markdownToManuscriptBlocks(testEditor, markdown),
      ),
    ).toBe(markdown);
  });

  it('round-trips raw HTML blocks, anchors and comments verbatim', () => {
    const cases = [
      '<a id="fig:arpes"></a>\n\nCaption text.',
      'Before.\n\n<!-- a working comment -->\n\nAfter.',
      '<div class="note">\n  <p>Raw HTML block</p>\n</div>\n\nAfter.',
      '<table>\n  <tr><td>Raw</td></tr>\n</table>',
    ];
    for (const markdown of cases) {
      expect(
        manuscriptBlocksToMarkdown(
          testEditor,
          markdownToManuscriptBlocks(testEditor, markdown),
        ),
      ).toBe(markdown);
    }
  });

  it('keeps superscripts, subscripts and notes through an edit', () => {
    const cases = [
      'CO<sub>2</sub> at 10<sup>−3</sup> m, see <sup>[@a2020]</sup>.',
      'Checked <!-- ask about [@a2020] and $5 --> twice.',
      '<!-- first paragraph\n\nsecond paragraph -->\n\nAfter.',
      '```\n<sup>x</sup> <!-- y -->\n```',
    ];
    for (const markdown of cases) {
      expect(
        manuscriptBlocksToMarkdown(
          testEditor,
          markdownToManuscriptBlocks(testEditor, markdown),
        ),
      ).toBe(markdown);
    }
  });

  it('shows raised text as a style and a note as a chip', () => {
    const [block] = markdownToManuscriptBlocks(
      testEditor,
      'EC^b^ is H<sub>2</sub>O<!-- check -->',
    );

    expect(block.content).toEqual([
      { type: 'text', text: 'EC', styles: {} },
      { type: 'text', text: 'b', styles: { superscript: true } },
      { type: 'text', text: ' is H', styles: {} },
      { type: 'text', text: '2', styles: { subscript: true } },
      { type: 'text', text: 'O', styles: {} },
      { type: 'note', props: { text: ' check ' } },
    ]);
  });

  it('keeps raised text and notes in table cells', () => {
    const cell = (text: string) => [{ type: 'text', text, styles: {} }];
    const table = {
      type: 'table',
      props: {},
      content: {
        type: 'tableContent',
        rows: [
          {
            cells: [
              { type: 'tableCell', content: cell('m\uE0B02\uE0B1 [@a2020]') },
              cell('b <!-- n -->'),
            ],
          },
        ],
      },
      children: [],
    };
    const converted = manuscriptTokensToNodes([table]);
    const types = JSON.stringify(converted);

    expect(types).toContain('"superscript":true');
    expect(types).toContain('"type":"citation"');
    expect(types).toContain('"type":"note"');
    expect(manuscriptNodesToTokens(converted)).toEqual([table]);
  });

  it('puts the spaces of a bold run outside it', () => {
    expect(
      manuscriptNodesToTokens([
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'bold ', styles: { bold: true } }],
        },
      ])[0].content,
    ).toEqual([
      { type: 'text', text: 'bold', styles: { bold: true } },
      { type: 'text', text: ' ', styles: {} },
    ]);
  });

  it('does not stash html-ish lines inside fenced code or inline text', () => {
    const markdown =
      '```html\n<div>already fenced</div>\n```\n\nUse <b>bold</b> inline.';
    expect(
      manuscriptBlocksToMarkdown(
        testEditor,
        markdownToManuscriptBlocks(testEditor, markdown),
      ),
    ).toBe(markdown);
  });
});

it('restores math-like text in link destinations without promoting linked text', () => {
  const linkEditor = {
    tryParseMarkdownToBlocks: (markdown: string) => [
      {
        type: 'paragraph',
        content: [
          {
            type: 'link',
            href: markdown,
            content: [{ type: 'text', text: markdown, styles: {} }],
          },
        ],
      },
    ],
    blocksToMarkdownLossy: () => '',
  };
  const [block] = markdownToManuscriptBlocks(
    linkEditor,
    'https://example.test/$x_y$',
  );
  expect(block.content[0].href).toBe('https://example.test/$x_y$');
  expect(block.content[0].content[0].text).toBe('https://example.test/$x_y$');
});

describe('a bare key in the editor', () => {
  const knownKeys = new Set(['moss1984', 'van_der_Oak2016']);
  const nodesIn = (markdown: string) =>
    markdownToManuscriptBlocks(testEditor, markdown, knownKeys)[0].content;

  it('is a citation where the paper has the reference, and is saved as typed', () => {
    const markdown =
      'As @moss1984, (@van_der_Oak2016) and [@moss1984] say; @moss and a@moss1984.org do not.';
    const blocks = markdownToManuscriptBlocks(testEditor, markdown, knownKeys);
    const citations = blocks[0].content.filter(
      (node) => (node as { type: string }).type === 'citation',
    ) as { props: { citationKey: string } }[];
    expect(
      citations.map(({ props }) => citationClusterFromProp(props.citationKey)),
    ).toEqual([
      [expect.objectContaining({ citationKey: 'moss1984', isNarrative: true })],
      [
        expect.objectContaining({
          citationKey: 'van_der_Oak2016',
          isNarrative: true,
        }),
      ],
      [expect.not.objectContaining({ isNarrative: true })],
    ]);
    expect(manuscriptBlocksToMarkdown(testEditor, blocks)).toBe(markdown);
  });

  it('stays text behind a backslash, which is kept', () => {
    const markdown = 'Not \\@moss1984 nor \\[@moss1984].';
    const blocks = markdownToManuscriptBlocks(testEditor, markdown, knownKeys);
    expect(blocks[0].content).toEqual([
      expect.objectContaining({ type: 'text' }),
    ]);
    expect(manuscriptBlocksToMarkdown(testEditor, blocks)).toBe(markdown);
  });

  it('stays text where the references are not known', () => {
    expect(nodesIn('As @unknown says.')).toEqual([
      expect.objectContaining({ text: 'As @unknown says.' }),
    ]);
  });

  it('becomes a bracketed citation once it carries a page', () => {
    const [item] = citationClusterFromProp(
      citationClusterToProp([
        {
          citationKey: 'moss1984',
          locator: 'p. 4',
          prefix: '',
          suffix: '',
          suppressAuthor: false,
          isNarrative: true,
        },
      ]),
    );
    expect(item).toEqual(expect.not.objectContaining({ isNarrative: true }));
  });
});
