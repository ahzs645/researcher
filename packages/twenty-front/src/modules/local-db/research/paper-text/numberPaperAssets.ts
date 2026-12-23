import { numberAssets } from '@/local-db/research/manuscript/manuscriptNumbering';
import {
  type FigureLike,
  type JournalStyle,
  type NumberedFigure,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

const KIND_LABELS: Record<string, string> = {
  TABLE: 'Table',
  EQUATION: 'Equation',
  SCHEME: 'Scheme',
  BOX: 'Box',
};

// All figures and tables of a paper in their order, for a list or the editor.
// Those that print have the number they print with. Those switched off have
// none, so they never shift the others.
export const numberPaperAssets = (
  figures: FigureLike[],
  style: JournalStyle,
  sections: SectionLike[] | undefined,
  offIds: ReadonlySet<string>,
): NumberedFigure[] => {
  const all = numberAssets(figures, style, sections);
  if (offIds.size === 0) return all;
  const printed = new Map(
    numberAssets(
      figures.filter(({ id }) => !offIds.has(id)),
      style,
      sections?.filter(({ id }) => !offIds.has(id)),
    ).map((figure) => [figure.id, figure]),
  );
  return all.map((figure) => {
    const label = `${KIND_LABELS[figure.assetKind ?? ''] ?? 'Figure'} (off)`;
    return (
      printed.get(figure.id) ?? {
        ...figure,
        number: '',
        label,
        crossRefLabel: label,
      }
    );
  });
};

export const isSwitchedOffAsset = ({ number }: NumberedFigure): boolean =>
  number === '';
