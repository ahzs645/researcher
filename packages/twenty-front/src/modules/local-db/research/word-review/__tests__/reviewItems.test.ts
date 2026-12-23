/** @jest-environment node */
import {
  applied,
  cut,
  deleted,
  editFile,
  inserted,
  INTRODUCTION,
  METHODS,
  paragraphXml,
  reviewOf,
  run,
  sendPaper,
  type SentPaper,
} from './wordReviewFixture';

const METHODS_KEY = 'manuscriptSection/methods/content';
const SAMPLES = run('Samples stayed cold. They were filtered twice.');
let sent: SentPaper;
beforeAll(async () => {
  sent = await sendPaper();
});

const review = (edits: Array<[string, string]>) =>
  reviewOf(sent, editFile(sent.file, edits));

describe('tracked changes', () => {
  it('puts an added word where it was typed', () => {
    const items = review([
      ['Cities add more', cut('Cities add ', inserted(run('far ')), 'more')],
    ]);
    expect(items).toMatchObject([
      {
        kind: 'INSERTED',
        author: 'Robin Vale',
        date: '2026-03-02T10:00:00Z',
        isTracked: true,
        before: 'Cities add ',
        added: 'far ',
        after: 'more of them each year.',
      },
    ]);
    expect(applied(sent, items)).toBe(
      INTRODUCTION.replace('Cities add more', 'Cities add far more'),
    );
  });

  it('takes a deleted word out', () => {
    const items = review([
      [
        'Cities add more of them each',
        cut('Cities add more ', deleted('of them '), 'each'),
      ],
    ]);
    expect(items).toMatchObject([{ kind: 'DELETED', removed: 'of them ' }]);
    expect(applied(sent, items)).toBe(INTRODUCTION.replace('of them ', ''));
  });

  it('reads a deletion and an insertion side by side as one replacement', () => {
    const items = review([
      [
        'Cities add',
        cut('', deleted('Cities') + inserted(run('Towns')), ' add'),
      ],
    ]);
    expect(items).toMatchObject([
      { kind: 'REPLACED', removed: 'Cities', added: 'Towns' },
    ]);
    expect(applied(sent, items)).toBe(INTRODUCTION.replace('Cities', 'Towns'));
  });

  it('keeps the edits of two people apart', () => {
    const items = review([
      [
        'Cities add',
        cut(
          '',
          deleted('Cities') + inserted(run('Towns'), 'Kit Marsh'),
          ' add',
        ),
      ],
    ]);
    expect(items.map(({ kind, author }) => [kind, author])).toEqual([
      ['DELETED', 'Robin Vale'],
      ['INSERTED', 'Kit Marsh'],
    ]);
  });

  it('leaves out what was typed and taken back in the same review', () => {
    const items = review([
      ['Cities add', cut('Cities ', inserted(deleted('never ')), 'add')],
    ]);
    expect(items).toEqual([]);
  });

  it('keeps bold where the added words are bold', () => {
    const items = review([
      [
        'Cities add more',
        cut('Cities add ', inserted(run('far', '<w:b/>') + run(' ')), 'more'),
      ],
    ]);
    expect(applied(sent, items)).toContain('Cities add **far** more');
  });

  it('puts words at the end of a bold word inside or outside of it', () => {
    const inside = review([
      [
        'metals</w:t></w:r>',
        `metals</w:t></w:r>${inserted(run(' and salts', '<w:b/>'))}`,
      ],
    ]);
    expect(applied(sent, inside)).toContain('**metals and salts** from');
    const outside = review([
      [
        'metals</w:t></w:r>',
        `metals</w:t></w:r>${inserted(run(' and salts'))}`,
      ],
    ]);
    expect(applied(sent, outside)).toContain('**metals** and salts from');
  });

  it('takes the marks with a deleted bold word', () => {
    const items = review([
      [run('metals', '<w:b/>'), deleted('metals', 'Robin Vale', '<w:b/>')],
    ]);
    expect(applied(sent, items)).toContain('Snow holds  from the air');
  });
});

describe('edits made without Track Changes', () => {
  it('finds a word typed over another', () => {
    const items = review([['Cities add', 'Towns add']]);
    expect(items).toMatchObject([
      {
        kind: 'REPLACED',
        isTracked: false,
        removed: 'Cities',
        added: 'Towns',
      },
    ]);
    expect(items[0].author).toBeUndefined();
    expect(applied(sent, items)).toBe(INTRODUCTION.replace('Cities', 'Towns'));
  });

  it('finds a paragraph that is gone', () => {
    const items = review([
      ['Samples stayed cold. They were filtered twice.', ''],
    ]);
    expect(items).toMatchObject([
      { kind: 'PARAGRAPH_DELETED', isTracked: false },
    ]);
    expect(applied(sent, items, METHODS_KEY)).toBe(
      METHODS.replace('Samples stayed cold. They were filtered twice.\n\n', ''),
    );
  });

  it('finds a paragraph that is new', () => {
    const items = review([
      [
        SAMPLES,
        `${run('A wholly new thought about wind.')}</w:p><w:p>${SAMPLES}`,
      ],
    ]);
    expect(applied(sent, items, METHODS_KEY)).toBe(
      METHODS.replace(
        'Samples stayed',
        'A wholly new thought about wind.\n\nSamples stayed',
      ),
    );
  });

  it('ignores a different kind of space', () => {
    expect(review([['Cities add', 'Cities\u00A0add']])).toEqual([]);
  });
});

describe('live parts', () => {
  it('keeps a citation when the sentence around it is typed again', () => {
    const items = review([
      [
        ' from the air ',
        cut(' from the ', deleted('air ') + inserted(run('city air ')), ''),
      ],
    ]);
    expect(applied(sent, items)).toContain('from the city air [@lee2019].');
  });

  it('keeps a citation inside a sentence that was replaced as a whole', () => {
    const items = review([
      [
        ' from the air ',
        `</w:t></w:r>${deleted(' from the air (Lee, 2019). Cities add')}${inserted(run(' out of the air (Lee, 2019). Towns add'))}<w:r><w:t xml:space="preserve">`,
      ],
      ['(Lee, 2019)</w:t></w:r>', '</w:t></w:r>'],
      ['. Cities add more', ' more'],
    ]);
    expect(items).toHaveLength(1);
    expect(applied(sent, items)).toContain(
      'out of the air [@lee2019]. Towns add more',
    );
  });

  it('asks before it touches a citation that was changed', () => {
    const items = review([['(Lee, 2019)', '(Lee, 2020)']]);
    expect(items).toMatchObject([
      {
        kind: 'REPLACED',
        caution: { kind: 'CITATION', token: '[@lee2019]' },
      },
    ]);
    // Accepted as it stands, the citation is still there.
    expect(applied(sent, items)).toBe(INTRODUCTION);
  });

  it('reports a typed-over value by its name and never writes over it', () => {
    const items = review([['3.2', '3.4']]);
    expect(items).toMatchObject([
      {
        caution: {
          kind: 'VALUE',
          token: '{{mean_zinc}}',
          valueName: 'mean_zinc',
        },
        splices: [],
      },
    ]);
    expect(items[0].detail).toContain('“mean_zinc”');
    expect(items[0].detail).toContain('3.4');
    expect(applied(sent, items)).toBe(INTRODUCTION);
  });

  it('leaves a reference alone when words beside it go', () => {
    const items = review([[' See ', cut(' ', deleted('See '), '')]]);
    expect(applied(sent, items)).toContain('[#zinc]. [#map] for the sites');
  });

  it('shows the number of a figure as nothing to change', () => {
    const items = review([['Figure 1. Map', 'Figure 2. Map']]);
    expect(items).toMatchObject([{ kind: 'UNPLACED', splices: [] }]);
  });

  it('asks before it changes a caption or a table cell', () => {
    const items = review([
      ['Map of the sites.', 'Map of all the sites.'],
      ['South', 'Southern'],
    ]);
    expect(items.map(({ caution, key }) => [caution?.kind, key])).toEqual([
      ['CAPTION', 'figure/map-id/caption'],
      ['CELL', 'figure/zinc-id/tableData'],
    ]);
    expect(applied(sent, items, 'figure/map-id/caption')).toBe(
      'Map of all the sites.',
    );
    expect(applied(sent, items, 'figure/zinc-id/tableData')).toContain(
      '| Southern | 4 |',
    );
  });

  it('shows a retyped equation as one', () => {
    const items = review([['<m:t>2</m:t>', '<m:t>3</m:t>']]);
    expect(items).toMatchObject([
      {
        caution: { kind: 'EQUATION', token: '$x^2$' },
        removed: '$x^2$',
        isTracked: false,
      },
    ]);
    expect(applied(sent, items, METHODS_KEY)).toMatch(
      /^We used \$x\^\{?3\}?\$ here/,
    );
  });
});

describe('whole paragraphs', () => {
  const TRACKED_BREAK =
    '<w:pPr><w:rPr><w:ins w:id="901" w:author="Robin Vale" w:date="2026-03-02T10:00:00Z"/></w:rPr></w:pPr>';

  it('puts a new paragraph after the one it follows', () => {
    const items = review([
      [
        '<w:p><w:pPr><w:numPr>',
        `<w:p>${TRACKED_BREAK}${inserted(run('A new thought.'))}</w:p><w:p><w:pPr><w:numPr>`,
      ],
    ]);
    expect(items).toMatchObject([
      {
        kind: 'PARAGRAPH_ADDED',
        added: expect.stringContaining('A new thought.'),
      },
    ]);
    expect(applied(sent, items)).toBe(
      INTRODUCTION.replace('- the first', 'A new thought.\n\n- the first'),
    );
  });

  it('splits a paragraph where it was split', () => {
    const items = review([
      [
        ' Cities add',
        `</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Cities add`,
      ],
    ]);
    expect(applied(sent, items)).toBe(
      INTRODUCTION.replace(' Cities add', '\n\nCities add'),
    );
  });

  it('deletes a tracked paragraph with its break', () => {
    const items = review([
      [SAMPLES, deleted('Samples stayed cold. They were filtered twice.')],
    ]);
    expect(items).toMatchObject([
      { kind: 'PARAGRAPH_DELETED', author: 'Robin Vale' },
    ]);
  });

  it('says where a paragraph among the references cannot go', () => {
    const items = review([
      ['City snow. Snow Letters.', 'City snow. Better Letters.'],
    ]);
    expect(items).toMatchObject([
      { kind: 'UNPLACED', detail: expect.stringContaining('reference') },
    ]);
  });
});

describe('moves and looks', () => {
  const move = (kind: 'moveFrom' | 'moveTo', content: string) =>
    `<w:${kind}RangeStart w:id="7" w:name="move1" w:author="Robin Vale" w:date="2026-03-02T10:00:00Z"/><w:${kind} w:id="8" w:author="Robin Vale" w:date="2026-03-02T10:00:00Z">${content}</w:${kind}><w:${kind}RangeEnd w:id="7"/>`;

  it('moves a whole list item, with the end of its paragraph', () => {
    const [first, second] = ['the first site', 'the second site'].map((words) =>
      paragraphXml(sent.file, words),
    );
    const moved = (kind: 'moveFrom' | 'moveTo') =>
      second
        .replace(/<w:bookmark(?:Start|End)[^>]*\/>/g, '')
        .replace(
          '</w:pPr>',
          `<w:rPr><w:${kind} w:id="9" w:author="Robin Vale" w:date="2026-03-02T10:00:00Z"/></w:rPr></w:pPr>`,
        )
        .replace(/<w:r>.*<\/w:r>/, (words) => move(kind, words));
    const items = reviewOf(
      sent,
      editFile(sent.file, [
        [second, moved('moveFrom')],
        [first, `${moved('moveTo')}${first}`],
      ]),
    );
    expect(items.map(({ kind }) => kind)).toEqual(['MOVED']);
    expect(applied(sent, items)).toBe(
      INTRODUCTION.replace(
        '- the first site\n- the second site',
        '- the second site\n- the first site',
      ),
    );
  });

  it('joins the two ends of a move', () => {
    const items = review([
      [
        'Samples stayed cold. They were filtered twice.',
        cut(
          '',
          move('moveFrom', run('Samples stayed cold. ')),
          'They were filtered twice.',
        ),
      ],
      [
        ' here for every sample.',
        cut(
          ' here for every sample.',
          move('moveTo', run(' Samples stayed cold.')),
          '',
        ),
      ],
    ]);
    expect(items).toMatchObject([{ kind: 'MOVED', author: 'Robin Vale' }]);
    expect(applied(sent, items, METHODS_KEY)).toContain(
      'for every sample. Samples stayed cold.\n\n[[asset:map]]\n\nThey were',
    );
  });

  it('makes words bold and italic where the reviewer did', () => {
    const items = review([
      [
        'Cities add',
        cut(
          '',
          '<w:r><w:rPr><w:i/><w:rPrChange w:id="9" w:author="Robin Vale" w:date="2026-03-02T10:00:00Z"><w:rPr/></w:rPrChange></w:rPr><w:t>Cities</w:t></w:r>',
          ' add',
        ),
      ],
    ]);
    expect(items).toMatchObject([
      { kind: 'FORMATTED', author: 'Robin Vale', added: 'Cities' },
    ]);
    expect(applied(sent, items)).toContain('*Cities* add more');
  });

  it('takes bold away again', () => {
    const items = review([['<w:rPr><w:b/></w:rPr>', '']]);
    expect(items).toMatchObject([{ kind: 'FORMATTED', isTracked: false }]);
    expect(applied(sent, items)).toContain('Snow holds metals from');
  });
});
