import { type SectionLike } from '@/local-db/research/manuscript/manuscriptTypes';

// One text of the paper: a section's content, its name, a figure's caption.
export type SourceField = {
  objectName: 'manuscript' | 'manuscriptSection' | 'figure';
  recordId: string;
  field: string;
};

export const sourceFieldKey = ({
  objectName,
  recordId,
  field,
}: SourceField): string => `${objectName}/${recordId}/${field}`;

export const parseSourceFieldKey = (key: string): SourceField => {
  const [objectName, recordId, field] = key.split('/');
  return {
    objectName: objectName as SourceField['objectName'],
    recordId,
    field,
  };
};

// What prints as something other than what is typed.
export type LiveKind =
  | 'CITATION'
  | 'CROSS_REFERENCE'
  | 'EQUATION'
  | 'VALUE'
  | 'NOTE'
  | 'CODE'
  // Words the export adds, such as "Figure 2." or a heading's number.
  | 'LABEL';

export type SourceBlockKind =
  | 'PARAGRAPH'
  | 'LIST_ITEM'
  | 'HEADING'
  | 'SECTION_HEADING'
  | 'TITLE'
  | 'EQUATION'
  | 'CAPTION'
  | 'CELL'
  | 'CODE';

// A stretch of the printed paragraph and the source it was printed from.
export type PrintedSpan = {
  kind: 'TEXT' | LiveKind;
  printedStart: number;
  printedEnd: number;
  sourceStart: number;
  sourceEnd: number;
};

export type SentParagraph = {
  // The bookmark around it in the Word file.
  mark: string;
  text: string;
  // Left out for what the export makes itself, such as the reference list.
  source?: {
    key: string;
    kind: SourceBlockKind;
    start: number;
    end: number;
    spans: PrintedSpan[];
  };
  cell?: { table: number; row: number; column: number };
  // Bold, italic, raised or lowered stretches, to see a change of look.
  looks: PrintedLook[];
  // The letters and signs of each equation, to see one that was retyped.
  equations: Array<{ at: number; text: string }>;
};

export type PrintedLook = {
  start: number;
  end: number;
  bold: boolean;
  italic: boolean;
  script?: 'superscript' | 'subscript';
};

// A stretch of a stored text that the file did not print.
export type HiddenText = { start: number; end: number };

// What was sent, kept so that a file coming back can be compared with it even
// after the paper, the journal format or this app has changed.
export type SentCopy = {
  version: 1;
  id: string;
  manuscriptId: string;
  savePointId?: string;
  createdAt: string;
  fileName: string;
  paragraphs: SentParagraph[];
  // The texts the paragraphs were printed from, by `sourceFieldKey`.
  sources: Record<string, string>;
  // What each of them held that was not printed, such as a passage that was
  // off. Absent where there was nothing.
  hidden?: Record<string, HiddenText[]>;
  // The names of the paper's numbers, to tell one inside a formula from a pair
  // of LaTeX braces.
  valueNames?: string[];
};

export type SourceSplice = {
  key: string;
  start: number;
  end: number;
  text: string;
};

export type ReviewItemKind =
  | 'INSERTED'
  | 'DELETED'
  | 'REPLACED'
  | 'MOVED'
  | 'FORMATTED'
  | 'PARAGRAPH_ADDED'
  | 'PARAGRAPH_DELETED'
  | 'PARAGRAPH_SPLIT'
  | 'PARAGRAPHS_JOINED'
  | 'COMMENT'
  // Seen in the file, with no place in the paper to put it.
  | 'UNPLACED';

// Why a change is never part of "accept all".
export type ReviewCaution =
  | { kind: LiveKind; token: string; valueName?: string }
  | { kind: 'CAPTION' | 'CELL' | 'HEADING' | 'OPTIONAL' | 'UNCERTAIN_SIDE' };

export type ReviewComment = {
  fileId: string;
  parentFileId?: string;
  text: string;
  isResolved: boolean;
  initials?: string;
  anchor?: { key: string; start: number; end: number };
  quote: string;
};

export type ReviewItem = {
  id: string;
  kind: ReviewItemKind;
  author?: string;
  // As written in the file, on the reviewer's own clock.
  date?: string;
  // False for an edit made without Track Changes, found by comparing.
  isTracked: boolean;
  key?: string;
  // Reading order within the file.
  order: number;
  before: string;
  removed: string;
  added: string;
  after: string;
  splices: SourceSplice[];
  caution?: ReviewCaution;
  // Citations and other live parts that go when the change is accepted.
  removedTokens: string[];
  // In words, when there is something to say beyond the change itself.
  detail?: string;
  comment?: ReviewComment;
};

export type ReviewDecision = {
  // SEEN is for what cannot be taken over, only read.
  state: 'ACCEPTED' | 'REJECTED' | 'APPLIED' | 'SEEN';
  // The author's own wording in place of the co-author's.
  text?: string;
  // The paper's text this wording replaces, where both sides had changed it.
  // When it no longer reads like this, the choice has to be made again.
  mine?: string;
};

export type ReviewDecisions = Record<string, ReviewDecision>;

export type ReceivedFile = {
  version: 1;
  fileName: string;
  receivedAt: string;
  sentCopyId?: string;
  savePointId?: string;
  // How the file was matched with the paper.
  basis: 'SENT_COPY' | 'SAVE_POINT' | 'CURRENT_PAPER';
  application?: string;
  items: ReviewItem[];
  // The texts the splices count in.
  sources: Record<string, string>;
};

export type ReviewSection = Pick<SectionLike, 'id' | 'name' | 'content'>;
