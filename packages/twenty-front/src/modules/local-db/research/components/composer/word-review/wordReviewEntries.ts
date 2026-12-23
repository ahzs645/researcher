import {
  type FigureLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import {
  commentSourceKey,
  type CommentRecord,
  sourceKeysOf,
} from '@/local-db/research/word-review/comments/commentFields';
import {
  editableText,
  type PlacedItem,
  placeReviewItems,
  type ReviewStanding,
} from '@/local-db/research/word-review/reviewMerge';
import { type StoredReview } from '@/local-db/research/word-review/reviewStore';
import {
  parseSourceFieldKey,
  type ReviewDecision,
  type ReviewItem,
} from '@/local-db/research/word-review/wordReviewTypes';

// One card of the review: a change, or a comment with its replies.
export type ReviewEntry = {
  id: string;
  item: ReviewItem;
  // Every item one decision is about.
  itemIds: string[];
  replies: ReviewItem[];
  // The comment and its replies are all in the paper already.
  isKnown: boolean;
  standing: ReviewStanding;
  conflict?: PlacedItem['conflict'];
  decision?: ReviewDecision;
  // Accepted before, but the paper changed since in the same words.
  isOutOfDate: boolean;
  // The wording to start from when the author edits the change.
  editable?: string;
  // The co-author's words cannot go in as they are: the author has to write
  // the citation, or the equation, themselves.
  needsOwnWords: boolean;
};

export type ReviewGroup = {
  id: string;
  title: string;
  entries: ReviewEntry[];
};

const proposesNothing = (
  { splices }: ReviewItem,
  sources: Record<string, string>,
): boolean =>
  splices.length > 0 &&
  splices.every(
    ({ key, start, end, text }) => sources[key]?.slice(start, end) === text,
  );

const isInPaper = (
  { author, date, comment }: ReviewItem,
  known: Map<string, CommentRecord>,
): boolean => {
  const existing = known.get(
    commentSourceKey({ author, date, text: comment?.text }),
  );
  return (
    existing !== undefined &&
    // Settled in Word since is news as well. A reply is settled with the
    // comment it answers, so only that one counts.
    (comment?.isResolved !== true ||
      comment.parentFileId !== undefined ||
      existing.isResolved === true)
  );
};

// The same rule the plan follows: such a change waits when the rest goes in.
const isDecisionOutOfDate = (
  decision: ReviewDecision | undefined,
  place: PlacedItem | undefined,
  { kind }: ReviewItem,
): boolean => {
  if (decision?.state !== 'ACCEPTED' || kind === 'COMMENT') return false;
  switch (place?.standing) {
    case 'ALREADY':
      return false;
    case 'CLEAN':
      return decision.mine !== undefined;
    case 'CONFLICT':
      return (
        decision.text === undefined || decision.mine !== place.conflict?.mine
      );
    default:
      return true;
  }
};

const byReading = (first: ReviewItem, second: ReviewItem): number =>
  first.order - second.order;

export const buildReviewEntries = (
  { file, decisions }: Pick<StoredReview, 'file' | 'decisions'>,
  currentTexts: Record<string, string | undefined>,
  comments: CommentRecord[],
): ReviewEntry[] => {
  const placed = placeReviewItems(file, decisions, currentTexts);
  const known = new Map(
    comments.flatMap((comment) =>
      sourceKeysOf(comment).map((key): [string, CommentRecord] => [
        key,
        comment,
      ]),
    ),
  );
  const fileIds = new Set(
    file.items.flatMap(({ comment }) => comment?.fileId ?? []),
  );
  const repliesTo = new Map<string, ReviewItem[]>();
  const isReply = ({ comment }: ReviewItem): boolean =>
    comment?.parentFileId !== undefined && fileIds.has(comment.parentFileId);
  for (const item of file.items) {
    const parentId = item.comment?.parentFileId;
    if (parentId === undefined || !isReply(item)) continue;
    repliesTo.set(parentId, [...(repliesTo.get(parentId) ?? []), item]);
  }
  return file.items
    .filter((item) => !isReply(item))
    .sort(byReading)
    .map((item): ReviewEntry => {
      const replies =
        item.comment === undefined
          ? []
          : (repliesTo.get(item.comment.fileId) ?? []);
      const thread = [item, ...replies];
      const place = placed.get(item.id);
      const isOutOfDate = isDecisionOutOfDate(decisions[item.id], place, item);
      return {
        id: item.id,
        item,
        itemIds: thread.map(({ id }) => id),
        replies,
        isKnown:
          item.kind === 'COMMENT' &&
          thread.every((member) => isInPaper(member, known)),
        standing: place?.standing ?? 'NO_PLACE',
        conflict: place?.conflict,
        decision: isOutOfDate ? undefined : decisions[item.id],
        isOutOfDate,
        editable: editableText(item, file.sources),
        needsOwnWords: proposesNothing(item, file.sources),
      };
    });
};

// Said about the file as a whole, not changed by anyone.
export const isNotice = ({
  item: { added, kind, removed },
}: {
  item: Pick<ReviewItem, 'added' | 'kind' | 'removed'>;
}): boolean => kind === 'UNPLACED' && removed === '' && added === '';

export const isOpen = (entry: ReviewEntry): boolean =>
  entry.decision === undefined &&
  !entry.isKnown &&
  entry.standing !== 'ALREADY' &&
  !isNotice(entry);

// What accepting this as it is comes to, or undefined when it cannot be.
export const acceptDecision = ({
  conflict,
  item,
  needsOwnWords,
  standing,
}: ReviewEntry): ReviewDecision | undefined => {
  if (item.kind === 'COMMENT') return { state: 'ACCEPTED' };
  if (needsOwnWords) return undefined;
  if (standing === 'CLEAN') return { state: 'ACCEPTED' };
  return standing === 'CONFLICT' && conflict !== undefined
    ? { state: 'ACCEPTED', text: conflict.theirs, mine: conflict.mine }
    : undefined;
};

export const canEditWording = ({
  conflict,
  editable,
  item,
  standing,
}: ReviewEntry): boolean =>
  item.kind !== 'COMMENT' &&
  ((standing === 'CLEAN' &&
    editable !== undefined &&
    item.kind !== 'FORMATTED') ||
    conflict !== undefined);

// What "accept all" takes. The rest is for the author to look at one by one.
export const isClear = (entry: ReviewEntry): boolean =>
  isOpen(entry) &&
  (entry.item.kind === 'COMMENT' ||
    (entry.standing === 'CLEAN' &&
      entry.item.caution === undefined &&
      !entry.needsOwnWords));

export const decideAll = (
  entries: ReviewEntry[],
  decision: ReviewDecision | undefined,
): Record<string, ReviewDecision | undefined> =>
  Object.fromEntries(
    entries.flatMap(({ itemIds }) => itemIds.map((id) => [id, decision])),
  );

export type ReviewShown =
  | 'ALL'
  | 'OPEN'
  | 'CHANGES'
  | 'COMMENTS'
  | 'UNTRACKED'
  | 'CAREFUL';

export type ReviewFilter = { shown: ReviewShown; author: string | null };

export const NOBODY = '';

export const authorOf = ({ item }: ReviewEntry): string =>
  item.author?.trim() ?? NOBODY;

const isShown = (entry: ReviewEntry, shown: ReviewShown): boolean => {
  switch (shown) {
    case 'ALL':
      return true;
    case 'OPEN':
      return isOpen(entry);
    case 'CHANGES':
      return entry.item.kind !== 'COMMENT';
    case 'COMMENTS':
      return entry.item.kind === 'COMMENT';
    case 'UNTRACKED':
      return (
        entry.item.kind !== 'COMMENT' &&
        !entry.item.isTracked &&
        !isNotice(entry)
      );
    case 'CAREFUL':
      return isOpen(entry) && !isClear(entry);
  }
};

export const filterEntries = (
  entries: ReviewEntry[],
  { shown, author }: ReviewFilter,
): ReviewEntry[] =>
  entries.filter(
    (entry) =>
      isShown(entry, shown) &&
      (author === null ||
        authorOf(entry) === author ||
        entry.replies.some((reply) => (reply.author?.trim() ?? '') === author)),
  );

const TITLE_GROUP = 'title';
const FIGURES_GROUP = 'figures';
const ELSEWHERE_GROUP = 'elsewhere';

// By the parts of the paper, in its own order.
export const groupEntries = (
  entries: ReviewEntry[],
  sections: SectionLike[],
  figures: FigureLike[],
): ReviewGroup[] => {
  const groupOf = ({ item }: ReviewEntry): string => {
    const key = item.key ?? item.comment?.anchor?.key;
    if (key === undefined) return ELSEWHERE_GROUP;
    const { objectName, recordId } = parseSourceFieldKey(key);
    if (objectName === 'manuscript') return TITLE_GROUP;
    const sectionId =
      objectName === 'figure'
        ? figures.find(({ id }) => id === recordId)?.sectionId
        : recordId;
    if (sections.some(({ id }) => id === sectionId)) return String(sectionId);
    return objectName === 'figure' ? FIGURES_GROUP : ELSEWHERE_GROUP;
  };
  const byGroup = new Map<string, ReviewEntry[]>();
  for (const entry of entries) {
    const id = groupOf(entry);
    byGroup.set(id, [...(byGroup.get(id) ?? []), entry]);
  }
  return [
    { id: TITLE_GROUP, title: 'Title and front matter' },
    ...sections.map(({ id, name }) => ({
      id,
      title: name?.trim() || 'Untitled section',
    })),
    { id: FIGURES_GROUP, title: 'Figures and tables' },
    { id: ELSEWHERE_GROUP, title: 'Elsewhere in the file' },
  ].flatMap((group) => {
    const own = byGroup.get(group.id);
    return own === undefined ? [] : [{ ...group, entries: own }];
  });
};

export type ReviewCounts = {
  accepted: number;
  rejected: number;
  open: number;
  applied: number;
};

export const countEntries = (entries: ReviewEntry[]): ReviewCounts => ({
  accepted: entries.filter(({ decision }) => decision?.state === 'ACCEPTED')
    .length,
  rejected: entries.filter(({ decision }) => decision?.state === 'REJECTED')
    .length,
  open: entries.filter(isOpen).length,
  applied: entries.filter(({ decision }) => decision?.state === 'APPLIED')
    .length,
});

export const listAuthors = (entries: ReviewEntry[]): string[] => [
  ...new Set(
    entries.flatMap((entry) => [
      authorOf(entry),
      ...entry.replies.map(({ author }) => author?.trim() ?? NOBODY),
    ]),
  ),
];
