import {
  listReplacedPaperDetails,
  withoutReplacedPaperDetails,
} from '@/local-db/research/manuscript/manuscriptPaperDetails';

const current = {
  name: 'My paper',
  authorLine: '',
  coverLetter: 'Dear editor',
  status: 'DRAFTING',
  exportStyleOverrides: '{}',
};
const update = {
  name: 'Their paper',
  authorLine: 'Ada',
  coverLetter: 'Dear reviewer',
  status: 'DRAFTING',
  exportStyleOverrides: '{"twoColumn":true}',
};

describe('paper details in an import', () => {
  it('names what would be replaced', () => {
    expect(listReplacedPaperDetails(current, update)).toEqual([
      'title',
      'cover letter',
    ]);
  });

  it('fills only what is empty unless told otherwise', () => {
    expect(withoutReplacedPaperDetails(current, update)).toEqual({
      authorLine: 'Ada',
      exportStyleOverrides: '{"twoColumn":true}',
    });
  });

  it('has nothing to ask for a new paper', () => {
    expect(
      listReplacedPaperDetails({ name: 'Untitled manuscript' }, update),
    ).toEqual([]);
  });
});
