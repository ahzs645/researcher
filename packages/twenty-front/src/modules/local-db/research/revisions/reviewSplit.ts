// Pasted reviews, cut into the comments a reply has to answer. This only
// proposes where to cut; the author confirms. No word of a review is dropped:
// what looks like neither a name nor a comment stays with the comment it
// stands beside.

export type ReviewDraft = { reviewer: string; text: string };

const REVIEWER_LINE =
  /^(?:#+\s*|\*+\s*)?(?:(?:report|review|comments?|remarks)\s+(?:from|by|of)\s+)?(?:the\s+)?((?:anonymous\s+)?(?:referee|reviewer)\s*(?:#|no\.?|number)?\s*(?:\d+|[A-H](?![a-z]))?|(?:handling\s+|associate\s+|topical\s+)?editor|community\s+(?:comment|member)\s*#?\s*\d*|(?:RC|CC|EC)\s*\d+)(?=\s*(?:$|[:.,;()\-–—*]|comments?\b|report\b|review\b|remarks\b|says\b))/i;

// “Reviewer 2, who asked for more, is right” is a sentence and not a heading.
const LONGEST_REVIEWER_LINE = 140;

const NUMBERED =
  /^\s*(?:\*+\s*)?(?:(?:major|minor|general|specific|technical)?\s*(?:comment|point|question|remark|issue)\s*#?\s*\d{1,3}\b|\(?\d{1,3}(?:\.\d{1,2})?[.)](?=\s)|#\d{1,3}\b)/i;
const LINE_REFERENCE =
  /^\s*(?:\*+\s*)?(?:(?:p|pp|page|pg)\.?\s*\d+\s*[,;:]?\s*)?(?:l|ll|line|lines)\.?\s*\d+/i;
const PAGE_REFERENCE = /^\s*(?:\*+\s*)?(?:p|pp|page|pg)\.?\s*\d+\s*[,;:.)]/i;
const BULLET = /^\s*[-•*–]\s+/;
const COMMENT_GROUP =
  /^\s*(?:#+\s*|\*+\s*)?(?:major|minor|general|specific|technical|detailed|other|further)\s+(?:comments?|points?|remarks?|issues?|corrections?|concerns?)\s*:?\s*\**\s*$/i;

const isReviewerLine = (line: string): string | null => {
  if (line.trim().length > LONGEST_REVIEWER_LINE) return null;
  const match = REVIEWER_LINE.exec(line.trim());
  if (match === null) return null;
  const rest = line.trim().slice(match[0].length);
  // A full sentence that happens to start with the word.
  if (/^\s*(?:,|says\b)/.test(rest) && /[.!?]\s*$/.test(rest)) return null;
  return match[1].replace(/\s+/g, ' ').replace(/#\s+/, '#').trim();
};

const paragraphsOf = (lines: string[]): string[] =>
  lines
    .join('\n')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);

const splitComments = (lines: string[]): string[] => {
  const isStart = lines.some((line) => NUMBERED.test(line))
    ? (line: string) =>
        NUMBERED.test(line) ||
        LINE_REFERENCE.test(line) ||
        COMMENT_GROUP.test(line)
    : lines.some(
          (line) => LINE_REFERENCE.test(line) || PAGE_REFERENCE.test(line),
        )
      ? (line: string) =>
          LINE_REFERENCE.test(line) ||
          PAGE_REFERENCE.test(line) ||
          COMMENT_GROUP.test(line)
      : lines.filter((line) => BULLET.test(line)).length > 1
        ? (line: string) => BULLET.test(line) || COMMENT_GROUP.test(line)
        : null;
  if (isStart === null) {
    // A heading alone is no comment. It goes with what follows it.
    const comments: string[] = [];
    let heading = '';
    for (const paragraph of paragraphsOf(lines)) {
      if (COMMENT_GROUP.test(paragraph)) heading = `${heading}${paragraph}\n`;
      else {
        comments.push(`${heading}${paragraph}`);
        heading = '';
      }
    }
    if (heading.length > 0) comments.push(heading.trim());
    return comments;
  }
  const comments: string[][] = [];
  for (const line of lines) {
    const last = comments.at(-1);
    const isOnlyHeading =
      last !== undefined &&
      last.every(
        (earlier) => earlier.trim().length === 0 || COMMENT_GROUP.test(earlier),
      );
    if (last === undefined || (isStart(line) && !isOnlyHeading)) {
      comments.push([line]);
    } else {
      last.push(line);
    }
  }
  return comments
    .map((comment) => comment.join('\n').trim())
    .filter((comment) => comment.length > 0);
};

export const splitReviews = (text: string): ReviewDraft[] => {
  const reviews: { reviewer: string; lines: string[] }[] = [];
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const reviewer = isReviewerLine(line);
    if (reviewer !== null) {
      // The rest of the line may already be a comment.
      const rest = line
        .trim()
        .replace(REVIEWER_LINE, '')
        .replace(/^[\s:.\-–—*]+|[\s*]+$/g, '')
        .replace(/^(?:comments?|report|review|remarks)\s*:?\s*$/i, '');
      reviews.push({ reviewer, lines: rest.length === 0 ? [] : [rest] });
      continue;
    }
    if (reviews.length === 0) reviews.push({ reviewer: '', lines: [] });
    reviews[reviews.length - 1].lines.push(line);
  }
  const named = reviews.filter(({ reviewer }) => reviewer.length > 0).length;
  return reviews.flatMap(({ reviewer, lines }) =>
    splitComments(lines).map((comment) => ({
      reviewer:
        reviewer.length > 0 ? reviewer : named === 0 ? 'Reviewer 1' : 'Editor',
      text: comment,
    })),
  );
};

export const joinWithPrevious = (
  drafts: ReviewDraft[],
  index: number,
): ReviewDraft[] =>
  index === 0
    ? drafts
    : drafts.flatMap((draft, position) =>
        position === index
          ? []
          : position === index - 1
            ? [{ ...draft, text: `${draft.text}\n\n${drafts[index].text}` }]
            : [draft],
      );

export const splitDraftAt = (
  drafts: ReviewDraft[],
  index: number,
  offset: number,
): ReviewDraft[] =>
  drafts.flatMap((draft, position) => {
    const parts = [
      draft.text.slice(0, offset).trim(),
      draft.text.slice(offset).trim(),
    ];
    return position === index && parts.every((part) => part.length > 0)
      ? parts.map((text) => ({ ...draft, text }))
      : [draft];
  });

// A new name holds for this comment and for those after it that shared the
// old one.
export const renameReviewer = (
  drafts: ReviewDraft[],
  index: number,
  reviewer: string,
): ReviewDraft[] => {
  const previous = drafts[index].reviewer;
  const end = drafts.findIndex(
    (draft, position) => position > index && draft.reviewer !== previous,
  );
  return drafts.map((draft, position) =>
    position >= index && (end === -1 || position < end)
      ? { ...draft, reviewer }
      : draft,
  );
};
