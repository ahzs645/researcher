import {
  parseMarkdownDocument,
  parseWordCharacterStyles,
  parseWordDocument,
  parseWordMlToMarkdown,
  parseWordStyleDefinitions,
  type WordImportOptions,
} from '@/local-db/research/manuscript/manuscriptDocImport';
import {
  assembleImportedDocument,
  deriveImportBlocks,
} from '@/local-db/research/manuscript/manuscriptImportBlocks';
import { prepareManuscriptImport } from '@/local-db/research/manuscript/manuscriptImportPrepare';
import { parseWordNumbering } from '@/local-db/research/manuscript/manuscriptWordLists';
import { collectWordFileNotices } from '@/local-db/research/manuscript/manuscriptWordNotices';

const run = (text: string, properties = '') =>
  `<w:r>${properties ? `<w:rPr>${properties}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const paragraph = (content: string, style = '', properties = '') =>
  `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${properties}</w:pPr>${content}</w:p>`;
const math = (content: string) => `<m:oMath>${content}</m:oMath>`;
const mathRun = (text: string, properties = '') =>
  `<m:r>${properties}<m:t>${text}</m:t></m:r>`;
const body = (...content: string[]) =>
  `<w:document><w:body>${content.join('')}</w:body></w:document>`;

const BOLD = '<w:b/>';
const ITALIC = '<w:i/>';
const RAISED = '<w:vertAlign w:val="superscript"/>';
const LOWERED = '<w:vertAlign w:val="subscript"/>';

const markdownOf = (content: string, options: WordImportOptions = {}) =>
  parseWordMlToMarkdown(body(paragraph(content)), options);

describe('Word headings', () => {
  it('reads numbered headings as headings, whatever their number looks like', () => {
    const document = parseWordDocument(
      body(
        paragraph(run('A paper'), 'Title'),
        paragraph(run('First Author'), ''),
        paragraph(run('Abstract'), 'Heading2'),
        paragraph(run('What was found.')),
        paragraph(run('1. Introduction'), 'Heading1'),
        paragraph(run('Why it was done.')),
        paragraph(run('2 What is measured?'), 'Heading1'),
        paragraph(run('2.1. Filters'), 'Heading2'),
        paragraph(run('How it was done.')),
        paragraph(run('3. Results')),
        paragraph(run('What came out.')),
      ),
    );

    expect(document.title).toBe('A paper');
    expect(document.authorLine).toBe('First Author');
    expect(
      document.sections
        .filter(({ sectionType }) => sectionType !== 'TITLE_PAGE')
        .map(({ name, level, content }) => [name, level, content]),
    ).toEqual([
      ['Abstract', 1, 'What was found.'],
      ['Introduction', 1, 'Why it was done.'],
      ['What is measured?', 1, ''],
      ['Filters', 2, 'How it was done.'],
      ['Results', 1, 'What came out.'],
    ]);
  });

  it('keeps the supplement a supplement without its numbers or its marker', () => {
    const document = parseWordDocument(
      body(
        paragraph(run('A paper'), 'Title'),
        paragraph(run('1 Introduction'), 'Heading1'),
        paragraph(run('Text.')),
        paragraph(run('Supplementary Material'), 'Heading1'),
        paragraph(run('S1 Origin of the curve'), 'Heading1'),
        paragraph(run('Text.')),
        paragraph(run('Further checks'), 'Heading1'),
        paragraph(run('Text.')),
      ),
    );

    expect(
      document.sections.map(({ name, placement }) => [name, placement]),
    ).toEqual([
      ['Introduction', 'MAIN'],
      ['Origin of the curve', 'SUPPLEMENT'],
      ['Further checks', 'SUPPLEMENT'],
    ]);
  });

  it('does not take a numbered sentence or a bold word for a heading', () => {
    const markdown = parseWordMlToMarkdown(
      body(
        paragraph(run('1. Methods differ. They always have.')),
        paragraph(run('See '.concat('the ')) + run('note', BOLD)),
        paragraph(run('This whole sentence is important.', BOLD)),
      ),
    );

    expect(markdown).not.toMatch(/^#/m);
    expect(parseMarkdownDocument(markdown).sections).toHaveLength(1);
  });

  it('takes a Markdown title over sections one level down', () => {
    expect(
      parseMarkdownDocument('# Soot\n\nA. Author\n\n## Results\n\nText.').title,
    ).toBe('Soot');
    expect(
      parseMarkdownDocument('# Methods\n\nText.\n\n## Filters\n\nText.').title,
    ).toBeUndefined();
  });
});

describe('Word text', () => {
  it('keeps bold, italics, raised and lowered text', () => {
    expect(
      markdownOf(
        run('We found ') +
          run('no loss ', BOLD) +
          run('in vivo', ITALIC) +
          run('; CO') +
          run('2', LOWERED) +
          run(' at 10 m') +
          run('−3', RAISED) +
          run('.'),
      ),
    ).toBe(
      'We found **no loss** *in vivo*; CO<sub>2</sub> at 10 m<sup>−3</sup>.',
    );
  });

  it('writes emphasis Markdown can read back', () => {
    expect(markdownOf(run('Site:', BOLD) + run('north'))).toBe(
      '**Site**:north',
    );
    expect(
      markdownOf(run('H', BOLD) + run('2', BOLD + LOWERED) + run('O', BOLD)),
    ).toContain('H');
    expect(
      markdownOf(
        run('by ') +
          run('two', BOLD) +
          run(' ') +
          run('words', BOLD) +
          run(' off', '<w:b w:val="0"/>'),
      ),
    ).toBe('by **two words** off');
    expect(
      markdownOf(run('x ') + run('named', '<w:rStyle w:val="Emph"/>'), {
        characterStyles: parseWordCharacterStyles(
          '<w:style w:type="character" w:styleId="Emph"><w:rPr><w:i/></w:rPr></w:style>',
        ),
      }),
    ).toBe('x *named*');
  });

  it('keeps links from both of the ways Word stores them', () => {
    expect(
      markdownOf(
        `${run('See ')}<w:hyperlink r:id="rId7">${run('the archive')}</w:hyperlink>.`,
        { hyperlinkByRelationshipId: { rId7: 'https://example.org/a_(b)' } },
      ),
    ).toContain('[the archive](<https://example.org/a_(b)>)');
    expect(
      markdownOf(
        '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> HYPERLINK "https://example.org" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' +
          run('here') +
          '<w:r><w:fldChar w:fldCharType="end"/></w:r>' +
          run(' and there'),
      ),
    ).toBe('[here](https://example.org) and there');
  });

  it('reads moved text once and deleted text not at all', () => {
    const xml = body(
      paragraph(
        `<w:moveFrom w:id="1" w:author="B">${run('Moved sentence. ')}</w:moveFrom>` +
          run('Start. ') +
          `<w:del w:id="2" w:author="B"><w:r><w:delText>Gone. </w:delText></w:r></w:del>` +
          `<w:ins w:id="3" w:author="B">${run('Added. ')}</w:ins>`,
      ),
      paragraph(
        `<w:moveTo w:id="4" w:author="B">${run('Moved sentence. ')}</w:moveTo>`,
      ),
    );

    expect(parseWordMlToMarkdown(xml)).toBe('Start. Added.\nMoved sentence.');
  });

  it('keeps an equation inside its sentence', () => {
    const tau = math(
      `<m:sSub><m:e>${mathRun('τ')}</m:e><m:sub>${mathRun('abs', '<m:rPr><m:sty m:val="p"/></m:rPr>')}</m:sub></m:sSub>`,
    );

    expect(markdownOf(run('where ') + tau + run(' is the depth.'))).toBe(
      String.raw`where $\tau_{\mathrm{abs}}$ is the depth.`,
    );
  });

  it('leaves typed dollars and asterisks alone', () => {
    expect(
      markdownOf(run('It cost $5 and $10; p &lt; 0.05* and *n* = 3')),
    ).toBe(String.raw`It cost $5 and $10; p < 0.05* and \*n\* = 3`);
    expect(markdownOf(run(String.raw`Typed $\tau$ in Word`))).toBe(
      String.raw`Typed $\tau$ in Word`,
    );
  });

  it('keeps lists and their numbers', () => {
    const numbering = parseWordNumbering(
      '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="5"><w:abstractNumId w:val="0"/></w:num>',
    );
    const item = (text: string, level: number) =>
      paragraph(
        run(text),
        '',
        `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="5"/></w:numPr>`,
      );

    expect(
      parseWordMlToMarkdown(
        body(item('One', 0), item('Inner', 1), item('Two', 0)),
        { numbering },
      ),
    ).toBe('1. One\n   - Inner\n2. Two');
  });

  it('keeps captions and cells free of marks they would print', () => {
    const styles = parseWordStyleDefinitions(
      '<w:style w:styleId="Caption"><w:name w:val="caption"/></w:style>',
    );
    const xml = body(
      paragraph(
        run('Figure 1. ', BOLD) + run('PM') + run('2.5', LOWERED),
        'Caption',
      ),
      `<w:tbl><w:tr><w:tc>${paragraph(run('Site', BOLD))}</w:tc><w:tc>${paragraph(run('m') + run('2', RAISED))}</w:tc></w:tr><w:tr><w:tc>${paragraph(run('A'))}</w:tc><w:tc>${paragraph(run('1'))}</w:tc></w:tr></w:tbl>`,
    );
    const markdown = parseWordMlToMarkdown(xml, { styles });

    expect(markdown).toContain('Figure 1. PM<sub>2.5</sub>');
    expect(markdown).toContain('| Site | m<sup>2</sup> |');
  });
});

describe('the blocks of the import wizard', () => {
  it('put lists and names with maths back together unchanged', () => {
    const markdown = [
      '# Results of $\\tau$',
      '- One\n  - Inner\n- Two',
      'Figure 1. Loss of $\\tau$',
    ];
    const blocks = deriveImportBlocks([
      { kind: 'paragraph', markdown: markdown[0] },
      { kind: 'paragraph', markdown: '- One' },
      { kind: 'paragraph', markdown: '  - Inner' },
      { kind: 'paragraph', markdown: '- Two' },
      { kind: 'paragraph', markdown: markdown[2] },
    ]);
    const document = assembleImportedDocument(blocks, {});

    expect(document.sections[0].name).toBe('Results of $\\tau$');
    expect(document.sections[0].content).toBe(
      `${markdown[1]}\n\n${markdown[2]}`,
    );
  });
});

describe('numbered Word equations', () => {
  it('become equation records the text refers to', () => {
    const document = parseWordDocument(
      body(
        paragraph(run('A paper'), 'Title'),
        paragraph(run('1 Theory'), 'Heading1'),
        paragraph(run('Equation (3) gives the loss; Eq. 9 does not.')),
        paragraph(
          `<w:r><w:tab/></w:r>${math(mathRun('τ=L'))}<w:r><w:tab/><w:t>(3)</w:t></w:r>`,
        ),
      ),
    );
    const prepared = prepareManuscriptImport(document, true);

    expect(prepared.sections[0].content).toBe(
      'Equation [#imported-equation-3] gives the loss; Eq. 9 does not.\n[[asset:imported-equation-3]]',
    );
    expect(prepared.figures).toEqual([
      expect.objectContaining({
        assetKind: 'EQUATION',
        equationLatex: String.raw`\tau =L`,
        sourceLabel: '3',
      }),
    ]);
  });
});

describe('what a Word file holds that is not imported', () => {
  it('is empty for a plain document', () => {
    expect(
      collectWordFileNotices({ documentXml: body(paragraph(run('Text.'))) }),
    ).toEqual([]);
  });

  it('names every comment with its author and passage', () => {
    const [notice] = collectWordFileNotices({
      documentXml: body(
        paragraph(
          `<w:commentRangeStart w:id="0"/>${run('the loss')}<w:commentRangeEnd w:id="0"/>${run(' is small')}`,
        ),
      ),
      commentsXml: `<w:comments><w:comment w:id="0" w:author="A. Supervisor"><w:p>${run('Which ')}${run('loss?')}</w:p></w:comment><w:comment w:id="1" w:author="B"><w:p>${run('Shorten.')}</w:p></w:comment></w:comments>`,
    });

    expect(notice).toMatchObject({
      id: 'comments',
      outcome: 'LOST',
      label: '2 comments',
      count: 2,
      details: [
        { text: 'Which loss?', author: 'A. Supervisor', quote: 'the loss' },
        { text: 'Shorten.', author: 'B' },
      ],
    });
  });

  it('counts notes and changes, and says which way each goes', () => {
    const notices = collectWordFileNotices({
      documentXml: body(
        paragraph(
          `<w:ins w:id="1" w:author="B">${run('Added')}</w:ins><w:del w:id="2" w:author="B"><w:r><w:delText>Gone</w:delText></w:r></w:del><w:moveTo w:id="3" w:author="B">${run('Moved')}</w:moveTo>`,
        ),
        paragraph(run('Marked', '<w:highlight w:val="yellow"/>')),
        // Only the paragraph mark was inserted: nothing to read.
        '<w:p><w:pPr><w:rPr><w:ins w:id="4" w:author="B"/></w:rPr></w:pPr></w:p>',
      ),
      footnotesXml: `<w:footnotes><w:footnote w:type="separator" w:id="-1"><w:p/></w:footnote><w:footnote w:id="1"><w:p>${run('A note.')}</w:p></w:footnote></w:footnotes>`,
      headerAndFooterXml: [
        `<w:ftr>${paragraph(run('Page ') + run('1'))}</w:ftr>`,
        `<w:hdr>${paragraph(run('Draft 3'))}</w:hdr>`,
      ],
    });

    expect(
      notices.map(({ id, outcome, count, details }) => [
        id,
        outcome,
        count,
        details[0]?.text,
      ]),
    ).toEqual([
      ['footnotes', 'LOST', 1, 'A note.'],
      ['highlights', 'LOST', 1, 'Marked'],
      ['headers-and-footers', 'LOST', 1, 'Draft 3'],
      ['insertions', 'ACCEPTED', 1, 'Added'],
      ['deletions', 'ACCEPTED', 1, 'Gone'],
      ['moves', 'ACCEPTED', 1, 'Moved'],
    ]);
  });
});
