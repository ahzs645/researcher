import { type PaperChange } from './markup/blockMarkup';
import { type LinkedPassage } from './reviewerComments';

const SUBJECT_NAMES: Record<PaperChange['subject'], string> = {
  TEXT: 'Text',
  HEADING: 'Heading',
  CAPTION: 'Caption',
  TABLE: 'Table',
  FIGURE: 'Figure',
  EQUATION: 'Equation',
};

const under = (change: PaperChange): string =>
  change.under.length === 0 ? '' : ` under “${change.under}”`;

export const describeChange = (change: PaperChange): string => {
  const what =
    change.kind === 'ADDED'
      ? 'new'
      : change.kind === 'REMOVED'
        ? 'removed'
        : 'changed';
  const text = (change.after || change.before).replace(/\s+/g, ' ');
  return `${SUBJECT_NAMES[change.subject]} ${what}${under(change)}: ${text.slice(0, 80)}`;
};

// Text, headings and captions are found by their line numbers. A table has
// none and an equation cannot be searched for, so those are named instead of
// quoted. Removed text is not there any more: its place is said in words, for
// the author to improve.
export const passageFromChange = (
  change: PaperChange,
  id: string,
): LinkedPassage => {
  const isRemoved = change.kind === 'REMOVED';
  const named = (name: string | undefined, kind: string): LinkedPassage => {
    const place = name ?? `${kind}${under(change)}`;
    return { id, text: '', place: isRemoved ? `Removed: ${place}` : place };
  };
  if (change.subject === 'TABLE') return named(change.label, 'Table');
  if (change.subject === 'EQUATION') {
    const number = /\([A-Z]?[\d.]+\)$/.exec(change.after || change.before)?.[0];
    return named(
      number === undefined ? undefined : `Equation ${number}`,
      'Equation',
    );
  }
  return isRemoved
    ? { id, text: change.before, place: `Removed${under(change)}` }
    : { id, text: change.after };
};
