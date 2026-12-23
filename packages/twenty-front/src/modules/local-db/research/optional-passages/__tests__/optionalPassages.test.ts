import {
  applyOptionalPassages,
  hiddenPassageRanges,
  fillOptionalPassages,
  readOptionalPassages,
} from '@/local-db/research/optional-passages/optionalPassages';

const print = (markdown: string, ...on: string[]): string =>
  applyOptionalPassages(markdown, (group) => on.includes(group)).text;

describe('applyOptionalPassages', () => {
  it('prints the passage while its group is on, and its stand-in while off', () => {
    const text =
      'We used [[option:aeth/tool]]one method[[with]]two methods, one an aethalometer[[/option]].';
    expect(print(text, 'aeth')).toBe(
      'We used two methods, one an aethalometer.',
    );
    expect(print(text)).toBe('We used one method.');
  });

  it('takes the space before a passage with it', () => {
    const text =
      'Iron was measured [[option:a/b]][[with]]as well[[/option]], and so on. [[option:a/c]][[with]]More.[[/option]] The end.';
    expect(print(text)).toBe('Iron was measured, and so on. The end.');
    expect(print(text, 'a')).toBe(
      'Iron was measured as well, and so on. More. The end.',
    );
    expect(print('[[option:a/b]][[with]]First.[[/option]] Second.')).toBe(
      'Second.',
    );
    expect(print('One [[option:a/b]][[with]]or more [[/option]]word')).toBe(
      'One word',
    );
  });

  it('takes whole paragraphs, list items and headings away', () => {
    const text = [
      'First.',
      '',
      '[[option:a/b]][[with]]',
      '',
      '## Optional',
      '',
      'Second.',
      '',
      '[[/option]]',
      '',
      'Third.',
    ].join('\n');
    expect(print(text)).toBe('First.\n\nThird.');
    expect(print(text, 'a')).toBe('First.\n\n## Optional\n\nSecond.\n\nThird.');
    expect(
      print('- one\n- [[option:a/b]][[with]]two[[/option]]\n- three'),
    ).toBe('- one\n- three');
    expect(print('[[option:a/b]][[with]]Only.[[/option]]\n\nNext.')).toBe(
      'Next.',
    );
    expect(print('Last.\n\n[[option:a/b]][[with]]Only.[[/option]]')).toBe(
      'Last.',
    );
  });

  it('handles passages inside one another', () => {
    const text =
      'A[[option:x/1]][[with]] b[[option:y/1]] c[[with]] d[[/option]] e[[/option]] f';
    expect(print(text)).toBe('A f');
    expect(print(text, 'x')).toBe('A b c e f');
    expect(print(text, 'x', 'y')).toBe('A b d e f');
    expect(print(text, 'y')).toBe('A f');
  });

  it('leaves code, formulas and notes alone', () => {
    const text = '`[[option:a/b]]` $[[option:a/b]]$ <!-- [[option:a/b]] -->';
    expect(print(text)).toBe(text);
  });

  it('counts a group nobody defined as off', () => {
    expect(print('Kept [[option:gone/x]][[with]]secret[[/option]].')).toBe(
      'Kept.',
    );
  });

  it('reads the marks of a draft kept in plain files', () => {
    const text =
      'We compare [[option:aeth/a]] and [[option:aeth/b]]two filters[[/option]] here.';
    const { uses } = applyOptionalPassages(text, () => true);
    expect(uses.map(({ words }) => words)).toEqual([undefined, undefined]);
    expect(print(text)).toBe('We compare and two filters here.');
    const filled = fillOptionalPassages(text, {
      'aeth/a': 'the aethalometer',
      'aeth/b': 'three filters',
    });
    expect(print(filled, 'aeth')).toBe(
      'We compare the aethalometer and three filters here.',
    );
    expect(print(filled)).toBe('We compare and two filters here.');
  });

  it('reports marks without their other half', () => {
    expect(
      applyOptionalPassages('One [[/option]] two', () => true),
    ).toMatchObject({ text: 'One  two', hasStrayMarks: true });
    const open = 'One [[option:a/b]][[with]] two\n\nThree';
    expect(applyOptionalPassages(open, () => false)).toMatchObject({
      text: 'One\n\nThree',
      unclosed: ['a/b'],
    });
    expect(readOptionalPassages(open).unclosed).toHaveLength(1);
  });

  it('leaves text without marks untouched', () => {
    const text = 'Nothing [[asset:fig]] here  \n\n\n\nto do';
    expect(print(text)).toBe(text);
  });
});

describe('hiddenPassageRanges', () => {
  const TEXTS = [
    'One [[option:g/a]]off[[with]]on[[/option]] two.',
    'One [[option:g/a]][[with]]\n\nBig one.\n\nBig two.\n\n[[/option]]\n\nTwo.',
    '- first\n- [[option:g/a]][[with]]second[[/option]]\n- third',
    'A [[option:g/a]]x [[option:h/b]]y[[with]]z[[/option]][[with]]w[[/option]] b.',
    'Only a place [[option:g/a]] here, and a stray [[/option]] mark.',
    'Code `[[option:g/a]]` and <!-- [[option:g/a]] --> stay.',
  ];
  // Nor the bullet of a list item that is gone.
  const withoutSpace = (text: string) => text.replace(/[\s-]+/g, '');

  it.each(TEXTS)('leaves exactly what is printed of %j', (text) => {
    for (const on of [[], ['g'], ['h'], ['g', 'h']]) {
      const isGroupOn = (group: string) => on.includes(group);
      let left = '';
      let index = 0;
      for (const { start, end } of hiddenPassageRanges(text, isGroupOn)) {
        expect(start).toBeGreaterThanOrEqual(index);
        left += text.slice(index, start);
        index = end;
      }
      left += text.slice(index);
      expect(withoutSpace(left)).toBe(
        withoutSpace(applyOptionalPassages(text, isGroupOn).text),
      );
    }
  });
});
