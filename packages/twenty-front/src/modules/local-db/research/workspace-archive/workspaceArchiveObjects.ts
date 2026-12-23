import { RESEARCH_OBJECT_SPECS } from '@/local-db/research/researchObjectModel';

// Records that belong to one paper, through their `manuscriptId`.
export const PAPER_CHILD_OBJECTS = [
  'manuscriptSection',
  'figure',
  'reference',
  'manuscriptComment',
] as const;

// Twenty's own objects that hold what a researcher typed: collaborators,
// institutions, notes and tasks.
const INCLUDED_STANDARD_OBJECTS = [
  'company',
  'person',
  'opportunity',
  'note',
  'noteTarget',
  'task',
  'taskTarget',
  'attachment',
] as const;

// Everything else, and why. A test compares both lists with the workspace's
// objects, so a new object cannot be forgotten.
export const LEFT_OUT_OBJECTS: Record<string, string> = {
  connectedAccount: 'holds sign-in tokens',
  workspaceMember: 'belongs to the sign-in of one browser',
  blocklist: 'belongs to a connected mailbox',
  calendarChannel: 'belongs to a connected calendar',
  calendarChannelEventAssociation: 'belongs to a connected calendar',
  calendarEvent: 'belongs to a connected calendar',
  calendarEventParticipant: 'belongs to a connected calendar',
  messageChannel: 'belongs to a connected mailbox',
  messageChannelMessageAssociation: 'belongs to a connected mailbox',
  messageChannelMessageAssociationMessageFolder:
    'belongs to a connected mailbox',
  messageFolder: 'belongs to a connected mailbox',
  messageParticipant: 'belongs to a connected mailbox',
  messageThread: 'belongs to a connected mailbox',
  message: 'belongs to a connected mailbox',
  timelineActivity: 'is a log the app writes itself',
  dashboard: 'needs the server',
  workflow: 'needs the server',
  workflowVersion: 'needs the server',
  workflowRun: 'needs the server',
  workflowAutomatedTrigger: 'needs the server',
  pet: 'is sample data',
  petCareAgreement: 'is sample data',
  rocket: 'is sample data',
  surveyResult: 'is sample data',
  employmentHistory: 'is sample data',
};

const isPaperObject = (objectName: string): boolean =>
  objectName === 'manuscript' ||
  (PAPER_CHILD_OBJECTS as readonly string[]).includes(objectName);

export const isPaperChildObject = (
  objectName: string,
): objectName is (typeof PAPER_CHILD_OBJECTS)[number] =>
  (PAPER_CHILD_OBJECTS as readonly string[]).includes(objectName);

// Written in this order, which is also the order an import creates them in.
export const WORKSPACE_ARCHIVE_OBJECTS: readonly string[] = [
  ...RESEARCH_OBJECT_SPECS.map((spec) => spec.nameSingular).filter(
    (objectName) => !isPaperObject(objectName),
  ),
  ...INCLUDED_STANDARD_OBJECTS,
  'manuscript',
  ...PAPER_CHILD_OBJECTS,
];

const STANDARD_PLURALS: Record<string, string> = {
  company: 'companies',
  opportunity: 'opportunities',
  person: 'people',
};

// Objects whose names read badly as files inside a paper's folder.
const PAPER_COLLECTION_NAMES: Record<string, string> = {
  manuscriptSection: 'sections',
  manuscriptComment: 'comments',
};

const toKebabCase = (value: string): string =>
  value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

// `projects`, `journal-templates`, `sections`: the name of the collection file
// and of the folder that holds its longer texts and images.
export const archiveCollectionName = (objectName: string): string =>
  PAPER_COLLECTION_NAMES[objectName] ??
  toKebabCase(
    RESEARCH_OBJECT_SPECS.find((spec) => spec.nameSingular === objectName)
      ?.namePlural ??
      STANDARD_PLURALS[objectName] ??
      `${objectName}s`,
  );

// Texts long enough to deserve a file of their own, with the ending an editor
// recognises. Images are found by their content instead.
export const ARCHIVE_TEXT_FILE_ENDINGS: Record<
  string,
  Record<string, string>
> = {
  manuscriptSection: { content: '.md' },
  applicationSection: { content: '.md' },
  reusableAnswer: { content: '.md' },
  dataset: { dataGrid: '.md', dataTable: '.csv' },
  figure: {
    tableData: '.table.md',
    equationLatex: '.tex',
    diagramSource: '.mmd',
  },
};

// A figure's drawing is a chart specification when it is JSON, and a Mermaid
// diagram otherwise.
export const ARCHIVE_JSON_FILE_ENDINGS: Record<
  string,
  Record<string, string>
> = { figure: { diagramSource: '.chart.json' } };
