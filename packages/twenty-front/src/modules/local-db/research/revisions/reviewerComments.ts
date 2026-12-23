import { isNonEmptyString } from '@sniptt/guards';

import { findPlaceholders } from '@/local-db/research/submission/submissionPlaceholders';

import {
  describeLocation,
  locatePassage,
  type PrintedPage,
} from './passageLocation';

export type ReviewerCommentStatus = 'OPEN' | 'DRAFTED' | 'DONE';

export type ReviewerComment = {
  id: string;
  submissionRoundId?: string | null;
  reviewer?: string | null;
  commentNumber?: number | null;
  commentText?: string | null;
  replyText?: string | null;
  changeText?: string | null;
  passages?: string | null;
  status?: string | null;
  hasNoChange?: boolean | null;
  orderIndex?: number | null;
};

export type LinkedPassage = {
  id: string;
  // As it stands in the revised paper.
  text: string;
  // Written by the author, for what has no line number, like a table.
  place?: string;
};

export const parsePassages = (
  value: string | null | undefined,
): LinkedPassage[] => {
  if (!isNonEmptyString(value)) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter(
          (passage): passage is LinkedPassage =>
            typeof passage === 'object' &&
            passage !== null &&
            typeof passage.id === 'string' &&
            typeof passage.text === 'string' &&
            (passage.place === undefined || typeof passage.place === 'string'),
        )
      : [];
  } catch {
    return [];
  }
};

export const serializePassages = (passages: LinkedPassage[]): string =>
  passages.length === 0 ? '' : JSON.stringify(passages);

export const sortComments = <TComment extends ReviewerComment>(
  comments: TComment[],
): TComment[] =>
  [...comments].sort(
    (first, second) => (first.orderIndex ?? 0) - (second.orderIndex ?? 0),
  );

export const statusOf = ({
  status,
}: Pick<ReviewerComment, 'status'>): ReviewerCommentStatus =>
  status === 'DONE' || status === 'DRAFTED' ? status : 'OPEN';

// Writing a reply starts a draft. Only the author says that it is done, and a
// reply that is emptied again is open.
export const statusAfterReply = (
  { status }: Pick<ReviewerComment, 'status'>,
  replyText: string,
): ReviewerCommentStatus =>
  replyText.trim().length === 0
    ? 'OPEN'
    : statusOf({ status }) === 'OPEN'
      ? 'DRAFTED'
      : statusOf({ status });

export type PassagePlace = {
  passage: LinkedPassage;
  // Null when the revised paper was not read, or does not hold the passage.
  place: string | null;
  isMissing: boolean;
  isRepeated: boolean;
};

export const placePassages = (
  comment: Pick<ReviewerComment, 'passages'>,
  pages: PrintedPage[] | null,
): PassagePlace[] =>
  parsePassages(comment.passages).map((passage) => {
    const location = pages === null ? null : locatePassage(passage.text, pages);
    const place =
      passage.place?.trim() ||
      (location === null ? null : describeLocation(location));
    return {
      passage,
      place,
      isMissing: pages !== null && place === null,
      isRepeated: !passage.place?.trim() && location?.isRepeated === true,
    };
  });

export type ReplyProblem = {
  commentId: string;
  label: string;
  detail: string;
  // Anything that is not finished makes the reply a draft.
  isBlocking: boolean;
};

export const commentLabel = ({
  reviewer,
  commentNumber,
}: Pick<ReviewerComment, 'reviewer' | 'commentNumber'>): string =>
  `${reviewer?.trim() || 'Reviewer'}, comment ${commentNumber ?? ''}`.trim();

export const findReplyProblems = (
  comments: ReviewerComment[],
  pages: PrintedPage[] | null,
): ReplyProblem[] =>
  comments.flatMap((comment): ReplyProblem[] => {
    const problem = (detail: string, isBlocking: boolean): ReplyProblem => ({
      commentId: comment.id,
      label: commentLabel(comment),
      detail,
      isBlocking,
    });
    const reply = comment.replyText?.trim() ?? '';
    const change = comment.changeText?.trim() ?? '';
    const places = placePassages(comment, pages);
    const placeholders = findPlaceholders(`${reply}\n${change}`);
    // Before the paper was read, references are still as they were written.
    const lostReference =
      pages === null
        ? undefined
        : /\[#[^\]\s]+\]/.exec(`${reply}\n${change}`)?.[0];
    return [
      ...(reply.length === 0
        ? [problem('No reply yet.', true)]
        : statusOf(comment) !== 'DONE'
          ? [problem('The reply is a draft. Mark it as done.', true)]
          : []),
      ...(placeholders.length === 0
        ? []
        : [problem(`Still to be written: ${placeholders[0]}`, true)]),
      ...(lostReference === undefined
        ? []
        : [
            problem(
              `${lostReference} is not in the revised paper, so it has no number to print.`,
              true,
            ),
          ]),
      ...places
        .filter(({ isMissing }) => isMissing)
        .map(({ passage }) =>
          problem(
            passage.text.trim().length === 0
              ? 'A quoted passage is empty. Fill it in or unlink it.'
              : `“${passage.text.slice(0, 80)}” is not in the numbered lines of the revised paper. Link it again, or write its place yourself, as for a table.`,
            true,
          ),
        ),
      ...places
        .filter(({ isRepeated }) => isRepeated)
        .map(({ passage }) =>
          problem(
            `“${passage.text.slice(0, 80)}” stands in more than one place. The first is given.`,
            false,
          ),
        ),
      ...(reply.length > 0 &&
      comment.hasNoChange !== true &&
      change.length === 0 &&
      places.length === 0
        ? [
            problem(
              'Says nothing about what changed in the paper. Link the change, or tick “No change to the paper”.',
              false,
            ),
          ]
        : []),
    ];
  });
