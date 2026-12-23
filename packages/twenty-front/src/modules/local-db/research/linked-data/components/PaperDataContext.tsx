import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from 'react';

import { type PaperDatasets } from '@/local-db/research/linked-data/hooks/usePaperDatasets';
import { type LinkedDataset } from '@/local-db/research/linked-data/namedValues';
import { type ChangedRecord } from '@/local-db/research/linked-data/recordChanges';
import {
  type FigureStyle,
  parseFigureStyle,
} from '@/local-db/research/manuscript/manuscriptFigureStyle';
import {
  type FigureLike,
  type JournalStyle,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import {
  type OptionalGroup,
  parseOptionalGroups,
} from '@/local-db/research/optional-passages/optionalGroups';
import {
  createPaperTextContext,
  type PaperTextContext,
  type PaperTextManuscript,
  resolvePaperText,
} from '@/local-db/research/paper-text/resolvePaperText';

// What was done last to the paper's data, for as long as the paper is open.
export type LastDataChange = {
  summary: string;
  changed: ChangedRecord[];
};

export type PaperData = {
  // Empty outside a paper, where nothing here can be edited.
  manuscriptId: string;
  manuscript: PaperTextManuscript;
  // As they are stored: parts of a group that is off are among them.
  sections: SectionLike[];
  figures: FigureLike[];
  references: ReferenceLike[];
  datasets: LinkedDataset[] | undefined;
  allDatasets: PaperDatasets['all'];
  groups: OptionalGroup[];
  text: PaperTextContext;
  // The sections as they print, and the ids of what is left out with a group.
  printedSections: SectionLike[];
  offPartIds: ReadonlySet<string>;
  // How the charts of this paper look in print.
  chartStyle: FigureStyle | null;
  lastChange: LastDataChange | null;
  setLastChange: (change: LastDataChange | null) => void;
};

const NO_PAPER: PaperData = {
  manuscriptId: '',
  manuscript: {},
  sections: [],
  figures: [],
  references: [],
  datasets: [],
  allDatasets: [],
  groups: [],
  text: createPaperTextContext({ manuscript: {}, figures: [] }),
  printedSections: [],
  offPartIds: new Set(),
  chartStyle: null,
  lastChange: null,
  setLastChange: () => undefined,
};

// The editor also opens where there is no composer around it, such as in the
// import wizard. Numbers and groups then show as they are written.
const PaperDataContext = createContext<PaperData>(NO_PAPER);

export const usePaperData = (): PaperData => useContext(PaperDataContext);

type PaperDataProviderProps = {
  children: ReactNode;
  manuscript: PaperTextManuscript & { id: string };
  sections: SectionLike[];
  figures: FigureLike[];
  references: ReferenceLike[];
  datasets: PaperDatasets;
  style: JournalStyle;
};

export const PaperDataProvider = ({
  children,
  manuscript,
  sections,
  figures,
  references,
  datasets,
  style,
}: PaperDataProviderProps) => {
  const [lastChange, setLastChange] = useState<
    (LastDataChange & { manuscriptId: string }) | null
  >(null);
  const chartStyle = useMemo(
    () => parseFigureStyle(style.figureStyle),
    [style.figureStyle],
  );
  const printed = useMemo(
    () =>
      resolvePaperText({
        manuscript,
        sections,
        figures,
        references,
        datasets: datasets.used,
      }),
    [datasets.used, figures, manuscript, references, sections],
  );
  const value = useMemo<PaperData>(
    () => ({
      manuscriptId: manuscript.id,
      manuscript,
      sections,
      figures,
      references,
      datasets: datasets.used,
      allDatasets: datasets.all,
      groups: parseOptionalGroups(manuscript.optionalGroups),
      text: createPaperTextContext({
        manuscript,
        figures,
        datasets: datasets.used,
      }),
      printedSections: printed.sections,
      offPartIds: new Set(
        printed.paperText.switchedOffParts.map(({ id }) => id),
      ),
      chartStyle,
      lastChange:
        lastChange?.manuscriptId === manuscript.id ? lastChange : null,
      setLastChange: (change) =>
        setLastChange(
          change === null ? null : { ...change, manuscriptId: manuscript.id },
        ),
    }),
    [
      chartStyle,
      datasets,
      figures,
      lastChange,
      manuscript,
      printed,
      references,
      sections,
    ],
  );
  return (
    <PaperDataContext.Provider value={value}>
      {children}
    </PaperDataContext.Provider>
  );
};
