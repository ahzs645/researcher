import {
  createHeadingNumberer,
  nestSectionHeadings,
  sectionNumberingFor,
} from '@/local-db/research/manuscript/manuscriptHeadingNumbers';

const COPERNICUS = {
  profileKey: 'copernicus-publications',
  sectionNumbering: true,
};

describe('nestSectionHeadings', () => {
  it('puts the headings typed in a section below that section', () => {
    expect(nestSectionHeadings('## Sites\ntext\n### North', 2)).toBe(
      '### Sites\ntext\n#### North',
    );
    expect(nestSectionHeadings('### Sites', 2)).toBe('### Sites');
    expect(nestSectionHeadings('## Sites', 3)).toBe('#### Sites');
  });

  it('leaves code alone', () => {
    const code = '```\n# comment\n```';
    expect(nestSectionHeadings(code, 2)).toBe(code);
  });
});

describe('section numbers', () => {
  it('numbers three levels the Copernicus way', () => {
    const { heading, headingsIn } = createHeadingNumberer(COPERNICUS);

    expect(heading('Abstract', 2, 'NONE')).toBe('Abstract');
    expect(heading('Introduction', 2, 'BODY')).toBe('1 Introduction');
    expect(heading('Methods', 2, 'BODY')).toBe('2 Methods');
    expect(headingsIn('### Data\n\n#### Sites\n\n##### Detail')).toBe(
      '### 2.1 Data\n\n#### 2.1.1 Sites\n\n##### Detail',
    );
    expect(headingsIn('### Fitting')).toBe('### 2.2 Fitting');
    expect(heading('Results', 2, 'BODY')).toBe('3 Results');
  });

  it('starts a supplement again at S1', () => {
    const { heading, headingsIn } = createHeadingNumberer(COPERNICUS);
    heading('Results', 2, 'BODY');

    expect(heading('Further checks', 2, 'SUPPLEMENT')).toBe(
      'S1 Further checks',
    );
    expect(headingsIn('### Years')).toBe('### S1.1 Years');
    expect(heading('Tables', 2, 'SUPPLEMENT')).toBe('S2 Tables');
  });

  it('keeps the dotted form of the other journal profiles', () => {
    const { heading } = createHeadingNumberer({ sectionNumbering: true });

    expect(heading('Introduction', 2)).toBe('1. Introduction');
    expect(heading('Aims', 3)).toBe('1.1 Aims');
  });

  it('numbers nothing below an unnumbered heading', () => {
    const { heading, headingsIn } = createHeadingNumberer(COPERNICUS);

    expect(heading('Data availability', 2, 'NONE')).toBe('Data availability');
    expect(headingsIn('### Archive')).toBe('### Archive');
    expect(heading('Discussion', 2, 'BODY')).toBe('1 Discussion');
  });

  it('never prints a second number beside a typed one', () => {
    const { heading } = createHeadingNumberer(COPERNICUS);

    expect(heading('1. Introduction', 2)).toBe('1 Introduction');
    expect(heading('4.2 Sites', 3)).toBe('4.2 Sites');
    expect(heading('24 h averages', 3)).toBe('1.2 24 h averages');
  });

  it('counts a skipped level as the next one down', () => {
    const { heading } = createHeadingNumberer(COPERNICUS);
    heading('Methods', 2);

    expect(heading('Sites', 4)).toBe('1.1 Sites');
  });

  it('adds nothing when the journal does not number sections', () => {
    const { heading, headingsIn } = createHeadingNumberer({});

    expect(heading('Methods', 2)).toBe('Methods');
    expect(headingsIn('### Data')).toBe('### Data');
  });
});

describe('sectionNumberingFor', () => {
  it.each([
    ['Data availability', 'OTHER', 'MAIN', 'NONE'],
    ['Code and data availability', 'OTHER', 'BACK_MATTER', 'NONE'],
    ['Financial support', 'FUNDING', 'BACK_MATTER', 'NONE'],
    ['Appendix A: Derivation', 'APPENDIX', 'SUPPLEMENT', 'NONE'],
    ['Further checks', 'APPENDIX', 'SUPPLEMENT', 'SUPPLEMENT'],
    ['Conclusions', 'CONCLUSION', 'BACK_MATTER', 'BODY'],
    ['Sensitivity', 'OTHER', 'MAIN', 'BODY'],
  ])('%s', (heading, sectionType, placement, expected) => {
    expect(sectionNumberingFor({ placement, sectionType }, heading)).toBe(
      expected,
    );
  });
});
