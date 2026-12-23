import {
  type ResearchObjectSpec,
  type ResearchSelectOption,
} from '@/local-db/research/researchObjectModel';

// A paper's submissions and the reviews they brought back. They are a record
// about the paper and not a part of its text, so they stay out of save points:
// going back to an older version must not forget what was sent to whom.

export const SUBMISSION_ROUND_OBJECT_NAME = 'submissionRound';
export const REVIEWER_COMMENT_OBJECT_NAME = 'reviewerComment';

export const OBJECTS_OUTSIDE_PAPER_VERSIONS: readonly string[] = [
  SUBMISSION_ROUND_OBJECT_NAME,
  REVIEWER_COMMENT_OBJECT_NAME,
];

export const SUBMISSION_STAGE_OPTIONS: ResearchSelectOption[] = [
  { value: 'FIRST_SUBMISSION', label: 'First submission', color: 'blue' },
  { value: 'REVISION', label: 'Revised submission', color: 'purple' },
  { value: 'ACCEPTED', label: 'Files after acceptance', color: 'green' },
  { value: 'OTHER', label: 'Other', color: 'gray' },
];

export const SUBMISSION_DECISION_OPTIONS: ResearchSelectOption[] = [
  { value: 'PENDING', label: 'Waiting for a decision', color: 'gray' },
  { value: 'MINOR_REVISION', label: 'Minor revision', color: 'yellow' },
  { value: 'MAJOR_REVISION', label: 'Major revision', color: 'orange' },
  { value: 'ACCEPTED', label: 'Accepted', color: 'green' },
  { value: 'REJECTED', label: 'Rejected', color: 'red' },
  { value: 'WITHDRAWN', label: 'Withdrawn', color: 'pink' },
];

export const REVIEWER_COMMENT_STATUS_OPTIONS: ResearchSelectOption[] = [
  { value: 'OPEN', label: 'Open', color: 'red' },
  { value: 'DRAFTED', label: 'Drafted', color: 'yellow' },
  { value: 'DONE', label: 'Done', color: 'green' },
];

export const SUBMISSION_OBJECT_SPECS: ResearchObjectSpec[] = [
  {
    nameSingular: SUBMISSION_ROUND_OBJECT_NAME,
    namePlural: 'submissionRounds',
    labelSingular: 'Submission round',
    labelPlural: 'Submission rounds',
    navSection: 'WORK',
    icon: 'IconSend',
    description: 'One submission of a paper to a journal, and its outcome',
    navColor: 'purple',
    nameFieldLabel: 'Round',
    nameFieldIcon: 'IconSend',
    fields: [
      {
        name: 'journalName',
        label: 'Journal',
        type: 'TEXT',
        icon: 'IconBook',
        description: 'As it was called when the paper was sent',
      },
      {
        name: 'stage',
        label: 'Stage',
        type: 'SELECT',
        icon: 'IconProgressCheck',
        options: SUBMISSION_STAGE_OPTIONS,
      },
      {
        name: 'submittedAt',
        label: 'Submitted',
        type: 'DATE_TIME',
        icon: 'IconCalendar',
      },
      {
        name: 'decision',
        label: 'Decision',
        type: 'SELECT',
        icon: 'IconGavel',
        options: SUBMISSION_DECISION_OPTIONS,
      },
      {
        name: 'decidedAt',
        label: 'Decided',
        type: 'DATE_TIME',
        icon: 'IconCalendarCheck',
      },
      {
        name: 'manuscriptNumber',
        label: 'Manuscript number',
        type: 'TEXT',
        icon: 'IconId',
      },
      {
        name: 'savePointId',
        label: 'Submitted version',
        type: 'TEXT',
        icon: 'IconHistory',
        description: 'The save point in History that was sent',
      },
      {
        name: 'files',
        label: 'Files made',
        type: 'TEXT',
        icon: 'IconFiles',
        description: 'JSON list of { name, bytes, sha256 }',
      },
      {
        name: 'orderIndex',
        label: 'Order',
        type: 'NUMBER',
        icon: 'IconSortAscendingNumbers',
      },
      { name: 'notes', label: 'Notes', type: 'TEXT', icon: 'IconNotes' },
    ],
    defaultColumns: [
      'manuscript',
      'journalName',
      'stage',
      'submittedAt',
      'decision',
    ],
  },
  {
    nameSingular: REVIEWER_COMMENT_OBJECT_NAME,
    namePlural: 'reviewerComments',
    labelSingular: 'Reviewer comment',
    labelPlural: 'Reviewer comments',
    navSection: 'WORK',
    icon: 'IconMessageCircle',
    description: 'One point of a review, with the reply to it. Confidential',
    navColor: 'orange',
    nameFieldLabel: 'Comment',
    nameFieldIcon: 'IconMessageCircle',
    fields: [
      {
        name: 'reviewer',
        label: 'Reviewer',
        type: 'TEXT',
        icon: 'IconUser',
      },
      {
        name: 'commentNumber',
        label: 'Number',
        type: 'NUMBER',
        icon: 'IconListNumbers',
      },
      {
        name: 'commentText',
        label: 'Comment',
        type: 'TEXT',
        icon: 'IconQuote',
      },
      {
        name: 'replyText',
        label: 'Reply',
        type: 'TEXT',
        icon: 'IconMessageReply',
      },
      {
        name: 'changeText',
        label: 'Change in the paper',
        type: 'TEXT',
        icon: 'IconPencil',
      },
      {
        name: 'passages',
        label: 'Linked passages',
        type: 'TEXT',
        icon: 'IconBraces',
        description: 'JSON list of the changed passages this reply points at',
      },
      {
        name: 'status',
        label: 'Status',
        type: 'SELECT',
        icon: 'IconProgressCheck',
        options: REVIEWER_COMMENT_STATUS_OPTIONS,
      },
      {
        name: 'hasNoChange',
        label: 'No change needed',
        type: 'BOOLEAN',
        icon: 'IconPencilOff',
        description: 'The reply explains why the paper stays as it is',
      },
      {
        name: 'orderIndex',
        label: 'Order',
        type: 'NUMBER',
        icon: 'IconSortAscendingNumbers',
      },
    ],
    defaultColumns: ['submissionRound', 'reviewer', 'commentNumber', 'status'],
  },
];
