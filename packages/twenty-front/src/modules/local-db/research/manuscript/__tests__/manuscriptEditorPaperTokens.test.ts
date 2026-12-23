import { BlockNoteEditor } from '@blocknote/core';

import { MANUSCRIPT_EDITOR_SCHEMA } from '@/local-db/research/components/editor/ManuscriptEditorSchema';
import {
  manuscriptBlocksToMarkdown,
  markdownToManuscriptBlocks,
} from '@/local-db/research/manuscript/manuscriptEditorContent';

const createEditor = () =>
  BlockNoteEditor.create({ schema: MANUSCRIPT_EDITOR_SCHEMA });

const roundTrip = (markdown: string) => {
  const editor = createEditor();
  const blocks = markdownToManuscriptBlocks(editor, markdown, new Set());
  editor.replaceBlocks(editor.document, blocks);
  return {
    text: manuscriptBlocksToMarkdown(editor, editor.document).trim(),
    json: JSON.stringify(editor.document),
  };
};

describe('numbers and optional passages in the section editor', () => {
  it.each([
    'The slope was {{slope_all_sites}} (n = {{n_all}}).',
    '**R² = {{r2_a}}** and *{{r2_b}}*',
    'Before [[option:aethalometer/band_note]][[with]]the *band* note[[/option]] after.',
    'We [[option:sulfate/a]]do not [[with]]do use {{n_s}} [[/option]]it.',
    '[[option:g/p]][[with]]First paragraph.\n\nSecond paragraph.[[/option]]',
    'A bare place [[option:g/p]] in the text.',
    '| Site | n |\n| --- | --- |\n| Delhi | {{n_delhi}} |',
    '- one {{a_b_c}}\n- two',
  ])('keeps %s as it is', (markdown) => {
    const { text } = roundTrip(markdown);
    const normalized = (value: string) =>
      value
        .replace(/^\* /gm, '- ')
        .replace(/ +\|/g, ' |')
        .replace(/-{3,}/g, '---')
        .replace(/\n{2,}(?=- )/g, '\n');
    expect(normalized(text)).toBe(markdown);
    // A second trip changes nothing any more.
    expect(roundTrip(text).text).toBe(text);
  });

  it('shows them as chips, also beside bold words', () => {
    const { json } = roundTrip(
      '**n = {{n_all}}** [[option:g/p]]out[[with]]in[[/option]]',
    );
    expect(json).toContain(
      '"type":"namedValue","props":{"name":"n_all","bold":true,"italic":false}',
    );
    expect(json.match(/"type":"optionMark"/g)).toHaveLength(3);
  });

  it('leaves code and escaped braces as text', () => {
    const { json } = roundTrip('Write `{{name}}` or \\{{name}} here.');
    expect(json).not.toContain('"type":"namedValue"');
  });
});
