import {
  canKeepBothVersions,
  keepOtherSectionVersion,
} from '@/local-db/data-source/keepOtherSectionVersion';
import { type SaveConflict } from '@/local-db/data-source/saveConflicts';
import {
  compareConflictTexts,
  conflictFieldLabel,
  conflictRecordLabel,
  conflictValueText,
} from '@/local-db/data-source/saveConflictText';

const conflict: SaveConflict = {
  kind: 'CHANGED',
  objectName: 'manuscriptSection',
  record: {
    id: 'text',
    name: 'Methods',
    manuscriptId: 'paper',
    content: 'Theirs.',
    orderIndex: 3,
  },
  fields: [{ name: 'content', mine: 'Mine.', theirs: 'Theirs.' }],
};

describe('save conflicts', () => {
  it('names the record and the field in plain words', () => {
    expect(conflictRecordLabel(conflict)).toBe('the section “Methods”');
    expect(conflictFieldLabel('altText')).toBe('Alt text');
    expect(conflictFieldLabel('content')).toBe('Text');
    expect(conflictValueText('data:image/png;base64,AAAA')).toBe(
      '(an uploaded picture)',
    );
  });

  it('marks only the lines that differ', () => {
    expect(compareConflictTexts('Same.\nMine.', 'Same.\nTheirs.')).toEqual([
      { text: 'Same.', isDifferent: false },
      { text: 'Mine.', isDifferent: true },
    ]);
  });

  it('can keep the other text as a section that is not exported', async () => {
    const createOne = jest.fn();
    expect(canKeepBothVersions(conflict)).toBe(true);
    await keepOtherSectionVersion({ createOne }, conflict);
    expect(createOne).toHaveBeenCalledWith(
      'manuscriptSection',
      {
        name: 'Methods (other version)',
        manuscriptId: 'paper',
        content: 'Theirs.',
        includeInExport: false,
        orderIndex: 3.5,
      },
      {},
    );
  });
});
