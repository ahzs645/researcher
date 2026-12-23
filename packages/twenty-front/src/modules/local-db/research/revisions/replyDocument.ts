import { type PrintedPage } from './passageLocation';
import {
  findReplyProblems,
  placePassages,
  type ReviewerComment,
  sortComments,
} from './reviewerComments';

// The reply to the reviewers before it is a Word file or a PDF. Copernicus
// asks for three parts: “(1) comments from referees/public, (2) author's
// response, and (3) author's changes in the manuscript”.
// https://www.atmospheric-measurement-techniques.net/peer_review/interactive_review_process.html

export type ReplyEntry = {
  number: string;
  comment: string;
  reply: string;
  change: string;
  hasNoChange: boolean;
  passages: { place: string; text: string }[];
};

export type ReplyDocument = {
  title: string;
  details: string[];
  // Set while something is open. Printed at the top, so an unfinished reply
  // cannot be taken for the finished one.
  draftNotice: string | null;
  reviewers: { name: string; entries: ReplyEntry[] }[];
};

export const REPLY_LABELS = {
  comment: 'Comment',
  reply: 'Response',
  change: 'Change in the manuscript',
} as const;

export const NO_CHANGE_TEXT = 'No change to the manuscript.';

// A reviewer's own words stay as they came.
export const printReplies = <TComment extends ReviewerComment>(
  comments: TComment[],
  print: (text: string) => string,
): TComment[] =>
  comments.map((comment) => ({
    ...comment,
    replyText: print(comment.replyText ?? ''),
    changeText: print(comment.changeText ?? ''),
  }));

export const buildReplyDocument = ({
  title,
  journalName,
  manuscriptNumber,
  authors,
  comments,
  pages,
  print = (text) => text,
}: {
  title: string;
  journalName?: string | null;
  manuscriptNumber?: string | null;
  authors?: string | null;
  comments: ReviewerComment[];
  pages: PrintedPage[] | null;
  // Fills in the paper's numbers and leaves out what is switched off, as in
  // the revised paper the reply goes with.
  print?: (text: string) => string;
}): ReplyDocument => {
  const sorted = printReplies(sortComments(comments), print);
  const open = new Set(
    findReplyProblems(sorted, pages)
      .filter(({ isBlocking }) => isBlocking)
      .map(({ commentId }) => commentId),
  ).size;
  const reviewers: ReplyDocument['reviewers'] = [];
  for (const comment of sorted) {
    const name = comment.reviewer?.trim() || 'Reviewer';
    let reviewer = reviewers.find((candidate) => candidate.name === name);
    if (reviewer === undefined) {
      reviewer = { name, entries: [] };
      reviewers.push(reviewer);
    }
    reviewer.entries.push({
      number: String(comment.commentNumber ?? reviewer.entries.length + 1),
      comment: comment.commentText?.trim() ?? '',
      reply: comment.replyText?.trim() ?? '',
      change: comment.changeText?.trim() ?? '',
      hasNoChange: comment.hasNoChange === true,
      passages: placePassages(comment, pages).map(({ passage, place }) => ({
        place: place ?? 'Place not found',
        // An equation or a table is only named: it is in the paper to see.
        text: passage.text.trim().length === 0 ? '' : `“${passage.text}”`,
      })),
    });
  }
  return {
    title: `Reply to the reviewers of “${print(title)}”`,
    details: [
      [journalName?.trim(), manuscriptNumber?.trim()]
        .filter((part) => part !== undefined && part.length > 0)
        .join(', '),
      authors?.trim() ?? '',
      ...(pages === null
        ? []
        : ['Page and line numbers are those of the revised manuscript.']),
    ].filter((detail) => detail.length > 0),
    draftNotice:
      open === 0
        ? null
        : `DRAFT. ${open} ${open === 1 ? 'comment is' : 'comments are'} not finished.`,
    reviewers,
  };
};

export const paragraphsIn = (text: string): string[] =>
  text
    .split(/\n+/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
