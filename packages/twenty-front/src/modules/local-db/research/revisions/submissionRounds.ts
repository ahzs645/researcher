import { isNonEmptyString } from '@sniptt/guards';

import {
  SUBMISSION_DECISION_OPTIONS,
  SUBMISSION_STAGE_OPTIONS,
} from '@/local-db/research/submission/submissionObjectSpecs';

// One submission of the paper: where it went, when, which version, and what
// came of it. The files are remembered by name, size and fingerprint. They are
// not kept: the save point can make them again, and the fingerprint tells
// whether a file at hand is the one that was made.

export type SubmittedFile = { name: string; bytes: number; sha256: string };

export type SubmissionRound = {
  id: string;
  name?: string | null;
  journalName?: string | null;
  stage?: string | null;
  submittedAt?: string | null;
  decision?: string | null;
  decidedAt?: string | null;
  manuscriptNumber?: string | null;
  savePointId?: string | null;
  files?: string | null;
  orderIndex?: number | null;
  notes?: string | null;
  createdAt?: string | null;
};

export const parseSubmittedFiles = (
  value: string | null | undefined,
): SubmittedFile[] => {
  if (!isNonEmptyString(value)) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (file): file is SubmittedFile =>
        typeof file === 'object' &&
        file !== null &&
        typeof file.name === 'string' &&
        typeof file.bytes === 'number' &&
        typeof file.sha256 === 'string',
    );
  } catch {
    return [];
  }
};

export const serializeSubmittedFiles = (files: SubmittedFile[]): string =>
  files.length === 0 ? '' : JSON.stringify(files);

export const describeFile = async (
  name: string,
  bytes: Uint8Array,
): Promise<SubmittedFile> => {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new Uint8Array(bytes).buffer,
  );
  return {
    name,
    bytes: bytes.length,
    sha256: [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join(''),
  };
};

// A file made again, or made later, takes the place of its earlier self.
export const withSubmittedFiles = (
  current: SubmittedFile[],
  added: SubmittedFile[],
): SubmittedFile[] => [
  ...current.filter(({ name }) => !added.some((file) => file.name === name)),
  ...added,
];

export const sortRounds = <TRound extends SubmissionRound>(
  rounds: TRound[],
): TRound[] =>
  [...rounds].sort(
    (first, second) =>
      (first.orderIndex ?? 0) - (second.orderIndex ?? 0) ||
      (first.createdAt ?? '').localeCompare(second.createdAt ?? ''),
  );

export const stageLabel = (stage: string | null | undefined): string =>
  SUBMISSION_STAGE_OPTIONS.find(({ value }) => value === stage)?.label ??
  'Submission';

export const decisionLabel = (decision: string | null | undefined): string =>
  SUBMISSION_DECISION_OPTIONS.find(({ value }) => value === decision)?.label ??
  'Waiting for a decision';

export const roundTitle = (
  journalName: string | null | undefined,
  stage: string | null | undefined,
): string =>
  [
    isNonEmptyString(journalName?.trim()) ? journalName?.trim() : 'Journal',
    stageLabel(stage).toLowerCase(),
  ].join(', ');
