import { type JournalPackageDefinition } from './journalPackageDefinition';

// Atmospheric Measurement Techniques, read on 23 December 2026 from
// https://www.atmospheric-measurement-techniques.net/submission.html and the
// policy pages it links to. The other Copernicus journals share these pages.
// Wording in quotation marks is the journal's own.

export const COPERNICUS_PACKAGE: JournalPackageDefinition = {
  rulesUrl:
    'https://www.atmospheric-measurement-techniques.net/submission.html',
  stages: [
    {
      id: 'FIRST_SUBMISSION',
      label: 'First submission',
      description:
        'One PDF for review with line and page numbers and the figures in place, the supplement as its own PDF, and the abstract and short summary to paste into the upload form.',
      files: [
        'MANUSCRIPT_PDF',
        'SUPPLEMENT_PDF',
        'ABSTRACT_TEXT',
        'SHORT_SUMMARY_TEXT',
      ],
    },
    {
      id: 'REVISION',
      label: 'Revised submission',
      description:
        'The same files for the revised paper. The journal also asks for the author’s response and a marked-up manuscript, each as one separate PDF. Make both under Revisions.',
      files: [
        'MANUSCRIPT_PDF',
        'SUPPLEMENT_PDF',
        'ABSTRACT_TEXT',
        'SHORT_SUMMARY_TEXT',
      ],
      alsoNeeds: ['Author’s response (PDF)', 'Marked-up manuscript (PDF)'],
    },
    {
      id: 'ACCEPTED',
      label: 'After acceptance',
      description:
        'The Word file with tables and figure captions at the end, every figure as f01, f02 and so on in one ZIP without folders, the key figure and the short summary.',
      files: [
        'MANUSCRIPT_DOCX',
        'FIGURES_ZIP',
        'SUPPLEMENT_PDF',
        'KEY_FIGURE',
        'SHORT_SUMMARY_TEXT',
      ],
    },
  ],
  statements: [
    {
      heading: 'Code availability',
      aliases: ['code availability statement', 'software availability'],
      need: 'IF_USED',
      hint: 'Needed when code is deposited. Say where it is and cite its DOI.',
    },
    {
      heading: 'Data availability',
      sectionType: 'DATA_AVAILABILITY',
      aliases: [
        'data availability statement',
        'availability of data(?: and materials)?',
      ],
      need: 'REQUIRED',
      hint: 'Say how the data can be accessed. Data that are not public need a detailed explanation of why.',
    },
    {
      heading: 'Code and data availability',
      aliases: ['data and code availability'],
      covers: ['Code availability', 'Data availability'],
      need: 'OPTIONAL',
    },
    { heading: 'Interactive computing environment', need: 'IF_USED' },
    {
      heading: 'Sample availability',
      need: 'IF_USED',
      hint: 'Needed for samples with an International Geo Sample Number.',
    },
    { heading: 'Video supplement', need: 'IF_USED' },
    { heading: 'Supplement link', aliases: ['supplement'], need: 'JOURNAL' },
    { heading: 'Team list', need: 'OPTIONAL' },
    {
      heading: 'Author contributions',
      sectionType: 'AUTHOR_CONTRIBUTIONS',
      aliases: [
        "authors?[’']?s? contributions?",
        'credit author(?:ship)?.*',
        'contributor roles',
      ],
      need: 'REQUIRED',
      hint: 'Say briefly what each author did. Front matter can write it from the contributor roles.',
    },
    {
      heading: 'Competing interests',
      sectionType: 'CONFLICTS',
      aliases: [
        'competing interests? statement',
        'conflicts? of interests?',
        'declaration of (?:competing )?interests?',
      ],
      need: 'REQUIRED',
      standardText:
        'The authors declare that they have no conflict of interest.',
      hint: 'With an author on the editorial board the journal asks for: “Some authors are members of the editorial board of journal X.”',
    },
    {
      heading: 'Statement on inclusion in global research',
      aliases: ['inclusivity in global research'],
      need: 'OPTIONAL',
      maximumWords: 100,
    },
    { heading: 'Disclaimer', need: 'OPTIONAL' },
    { heading: 'Special issue statement', need: 'JOURNAL' },
    {
      heading: 'Acknowledgements',
      sectionType: 'ACKNOWLEDGMENTS',
      aliases: ['acknowledge?ments?'],
      need: 'OPTIONAL',
    },
    {
      heading: 'Financial support',
      sectionType: 'FUNDING',
      aliases: ['funding(?: .*)?', 'financial disclosure'],
      need: 'EXPECTED',
      hint: 'Funders and grant numbers, the same as in the registration form.',
    },
    { heading: 'Review statement', need: 'JOURNAL' },
  ],
  limits: {
    manuscriptMegabytes: 50,
    supplementMegabytes: 50,
    figurePdfMegabytes: 2,
    figureBitmapMegabytes: 5,
    totalMegabytes: 30,
    figureMinimumWidthMm: 80,
    figureMinimumDotsPerInch: 300,
  },
  figures: {
    filePrefix: 'f',
    // “Composite figures containing multiple panels should be collected into
    // one file before submission.”
    splitPanels: false,
    acceptedTypes: ['pdf', 'ps', 'eps', 'jpg', 'png', 'tif'],
  },
  wordFile: { figuresAtEnd: 'CAPTIONS' },
  // “The abbreviation "Sect." should be used when it appears in running text
  // and should be followed by a number unless it comes at the beginning of a
  // sentence.”
  sectionReference: { inText: 'Sect. {n}', atSentenceStart: 'Section {n}' },
  equationReference: {
    inText: 'Eq. ({n})',
    atSentenceStart: 'Equation ({n})',
  },
  citesDataAndCode: true,
  aiPolicy: {
    url: 'https://www.atmospheric-measurement-techniques.net/policies/ai_policy.html',
    reminder:
      'Generative AI must not be used for text or interpretations. Help with grammar and readability does not need to be declared. Any other use must be described, with the name of the tool, its purpose and its extent.',
    where: 'Methods or Acknowledgements',
  },
};
