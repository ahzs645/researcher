import { styled } from '@linaria/react';
import { type ReactNode, useMemo, useState } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { IconPlus } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { StyledResearchActionBar } from '@/local-db/research/components/interface/ResearchActionBar';
import { assetPlacementMarker } from '@/local-db/research/manuscript/manuscriptAssetPlacement';
import { expandedFigureIdState } from '@/local-db/research/components/composer/assets/expandedFigureIdState';
import {
  type AssetFilter,
  filterAssets,
  findAssetProblems,
  findMentionedAssetIds,
  readableAssetTitle,
} from '@/local-db/research/components/composer/assets/findAssets';
import { ManuscriptAssetFilter } from '@/local-db/research/components/composer/assets/ManuscriptAssetFilter';
import { ResearchEmptyState } from '@/local-db/research/components/interface/ResearchEmptyState';
import { ManuscriptFigureCreateForm } from '@/local-db/research/components/ManuscriptFigureCreateForm';
import { ManuscriptFigureListItem } from '@/local-db/research/components/ManuscriptFigureListItem';
import {
  DATASET_GQL,
  type DatasetRecord,
} from '@/local-db/research/components/composer/manuscriptComposerData';
import {
  chartPngFromTable,
  deriveFigureNameFromCaption,
  fileToDataUrl,
  uniqueFigureKey,
} from '@/local-db/research/components/composer/manuscriptFigurePanelUtils';
import { type ChartKind } from '@/local-db/research/manuscript/manuscriptChart';
import { type FigureStyle } from '@/local-db/research/manuscript/manuscriptFigureStyle';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { numberPaperAssets } from '@/local-db/research/paper-text/numberPaperAssets';
import { type ManuscriptTableStyle } from '@/local-db/research/manuscript/manuscriptDocxTable';
import {
  type FigureLike,
  type JournalStyle,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { useCreateOneRecord } from '@/object-record/hooks/useCreateOneRecord';
import { useDeleteOneRecord } from '@/object-record/hooks/useDeleteOneRecord';
import { useFindManyRecords } from '@/object-record/hooks/useFindManyRecords';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';
import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { describeSaveError } from '@/local-db/data-source/saveErrors';
import { announceWorkspaceChange } from '@/local-db/data-source/workspaceChanges';
import { useDeletedSnackBar } from '@/local-db/research/components/composer/hooks/useDeletedSnackBar';
import { useManuscriptDraft } from '@/local-db/research/components/composer/hooks/useManuscriptDraft';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import {
  FigureKeyTakenError,
  renameFigureKey,
} from '@/local-db/research/renameFigureKey';
import { useAtomState } from '@/ui/utilities/state/jotai/hooks/useAtomState';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

const MANUSCRIPT_TABLE_STYLES: ManuscriptTableStyle[] = [
  'ACADEMIC',
  'GRID',
  'SHADED_HEADER',
  'BORDERLESS',
];

type ManuscriptFigurePanelProps = {
  manuscriptId: string;
  figures: FigureLike[];
  sections: SectionLike[];
  style: JournalStyle;
  // What the charts can do together, shown beside the button that adds one.
  toolbarActions?: ReactNode;
  toolbarForm?: ReactNode;
  onChanged: () => void;
  onSelectSection: (sectionId: string) => void;
  onFigureStyleChange: (figureStyle: FigureStyle | null) => Promise<void>;
};

const StyledPanel = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
`;

const NO_FILTER: AssetFilter = {
  search: '',
  kind: 'ALL',
  isOnlyProblems: false,
};

export const ManuscriptFigurePanel = ({
  manuscriptId,
  figures,
  sections,
  style,
  toolbarActions,
  toolbarForm,
  onChanged,
  onSelectSection,
  onFigureStyleChange,
}: ManuscriptFigurePanelProps) => {
  const { createOneRecord } = useCreateOneRecord({
    objectNameSingular: 'figure',
  });
  const { deleteOneRecord } = useDeleteOneRecord({
    objectNameSingular: 'figure',
  });
  const { records: datasetRecords } = useFindManyRecords({
    objectNameSingular: 'dataset',
    recordGqlFields: DATASET_GQL,
  });
  const { updateOneRecord } = useUpdateOneRecord();
  const { offPartIds } = usePaperData();
  const { enqueueDialog } = useDialogManager();
  const { enqueueSuccessSnackBar, enqueueErrorSnackBar } = useSnackBar();
  const [caption, setCaption] = useState('');
  const [assetKind, setAssetKind] = useState('FIGURE');
  const [placement, setPlacement] = useState('MAIN');
  const [imageUrl, setImageUrl] = useState('');
  const [tableData, setTableData] = useState('');
  const [equationLatex, setEquationLatex] = useState('');
  const [diagramSource, setDiagramSource] = useState('');
  const [chartKind, setChartKind] = useState<ChartKind>('bar');
  const [chartDatasetId, setChartDatasetId] = useState<string | null>(null);
  const [tableEditorVersion, setTableEditorVersion] = useState(0);
  const [isAdding, setIsAdding] = useState(false);
  const [isCreateFormOpen, setIsCreateFormOpen] = useState(false);
  const [expandedFigureId, setExpandedFigureId] = useAtomState(
    expandedFigureIdState,
  );
  const [filter, setFilter] = useState<AssetFilter>(NO_FILTER);
  const tableStyle =
    MANUSCRIPT_TABLE_STYLES.find(
      (candidate) => candidate === style.tableStyle,
    ) ?? 'ACADEMIC';

  // Only datasets that actually carry a plottable grid are offered.
  const plottableDatasets = useMemo(
    () =>
      (datasetRecords as unknown as DatasetRecord[]).filter(
        (dataset) =>
          typeof dataset.dataGrid === 'string' &&
          dataset.dataGrid.trim().length > 0,
      ),
    [datasetRecords],
  );

  const numbered = useMemo(
    () => numberPaperAssets(figures, style, sections, offPartIds),
    [figures, style, sections, offPartIds],
  );

  const mentionedIds = useMemo(
    () => findMentionedAssetIds(numbered, sections),
    [numbered, sections],
  );
  const shown = filterAssets(numbered, mentionedIds, filter);
  const problemCount = filterAssets(numbered, mentionedIds, {
    ...NO_FILTER,
    isOnlyProblems: true,
  }).length;

  const copyToken = (token: string, use: string) => {
    void navigator.clipboard
      .writeText(token)
      .then(() =>
        enqueueSuccessSnackBar({ message: `Copied ${token}. ${use}` }),
      )
      .catch(() =>
        enqueueErrorSnackBar({ message: `Could not copy. Type ${token}.` }),
      );
  };

  const { flush } = useManuscriptSaveStatus();
  const showDeleted = useDeletedSnackBar();

  // The form this fills in is unsaved until its button is pressed.
  useManuscriptDraft({
    source: 'new-figure',
    value: [caption, imageUrl, tableData, equationLatex, diagramSource].join(),
    isDirty: [caption, imageUrl, tableData, equationLatex, diagramSource].some(
      (text) => text.trim().length > 0,
    ),
  });

  // Answers whether the values were stored, so a form knows what it still
  // holds.
  const persistFigure = async (
    figure: FigureLike,
    values: Record<string, unknown>,
  ): Promise<boolean> => {
    try {
      await updateOneRecord({
        objectNameSingular: 'figure',
        idToUpdate: figure.id,
        updateOneRecordInput: values,
      });
    } catch {
      enqueueErrorSnackBar({ message: 'Could not save figure changes' });
      return false;
    }
    onChanged();
    return true;
  };

  const saveFigureStyle = (figureStyle: FigureStyle | null) => {
    void onFigureStyleChange(figureStyle)
      .then(() =>
        enqueueSuccessSnackBar({
          message:
            figureStyle === null
              ? 'Cleared the shared chart style'
              : 'All charts in this paper now use this style',
        }),
      )
      .catch(() =>
        enqueueErrorSnackBar({ message: 'Could not save the chart style' }),
      );
  };

  const changeFigureReferenceKey = async (
    figure: FigureLike,
    nextReferenceKey: string,
  ): Promise<boolean> => {
    // Text still held by an open form may cite the old key.
    await flush();
    const { db } = getBridgeDataSource();
    try {
      const changedIds = await renameFigureKey({
        database: db,
        figureId: figure.id,
        nextKey: nextReferenceKey,
      });
      for (const [objectName, recordIds] of Object.entries(changedIds)) {
        announceWorkspaceChange(
          { databaseName: db.name, objectName, recordIds },
          { isUnknownHere: true },
        );
      }
      enqueueSuccessSnackBar({
        message: `Updated reference key to #${nextReferenceKey}`,
      });
      return true;
    } catch (error) {
      enqueueErrorSnackBar({
        message:
          error instanceof FigureKeyTakenError
            ? error.message
            : describeSaveError(error, 'Could not update reference key'),
      });
      return false;
    }
  };

  const orderedPeers = (figure: FigureLike) =>
    numbered.filter(
      (candidate) =>
        candidate.assetKind === figure.assetKind &&
        candidate.placement === figure.placement,
    );

  const moveFigure = (figure: FigureLike, direction: -1 | 1) => {
    const peers = orderedPeers(figure);
    const index = peers.findIndex((candidate) => candidate.id === figure.id);
    const adjacent = peers[index + direction];
    if (!isDefined(adjacent)) return;
    const figureOrder =
      figure.orderIndex ??
      numbered.findIndex((candidate) => candidate.id === figure.id);
    const adjacentOrder =
      adjacent.orderIndex ??
      numbered.findIndex((candidate) => candidate.id === adjacent.id);
    void Promise.all([
      updateOneRecord({
        objectNameSingular: 'figure',
        idToUpdate: figure.id,
        updateOneRecordInput: { orderIndex: adjacentOrder },
      }),
      updateOneRecord({
        objectNameSingular: 'figure',
        idToUpdate: adjacent.id,
        updateOneRecordInput: { orderIndex: figureOrder },
      }),
    ])
      .then(onChanged)
      .catch(() =>
        enqueueErrorSnackBar({ message: 'Could not reorder asset' }),
      );
  };

  const deleteFigure = (figure: FigureLike) => {
    const assetLabel = figure.assetKind?.toLowerCase() ?? 'asset';
    enqueueDialog({
      title: `Delete ${assetLabel}?`,
      message: `Delete ${figure.name ?? `this ${assetLabel}`} ? Cross-reference tokens such as [#${figure.refKey ?? figure.id}] will remain as unresolved warnings.`,
      buttons: [
        { title: 'Cancel' },
        {
          title: 'Delete',
          accent: 'danger',
          role: 'confirm',
          onClick: () =>
            void deleteOneRecord(figure.id)
              .then(onChanged)
              .then(() =>
                showDeleted('figure', [figure.id], 'Deleted figure or table'),
              )
              .catch(() =>
                enqueueErrorSnackBar({
                  message: 'Could not delete figure or table',
                }),
              ),
        },
      ],
    });
  };

  // Create a chart figure from a Markdown data table: store it as a numbered
  // FIGURE (GENERATED source, or DATASET when plotting a dataset record) with
  // the rendered PNG, and keep the source table in `tableData` so it can be
  // re-plotted after edits.
  const createChartFigure = async (
    sourceTable: string,
    captionText: string,
    refKeyBase: string,
    orderIndex: number,
    options?: { kind?: ChartKind; datasetId?: string | null },
  ): Promise<boolean> => {
    const png = await chartPngFromTable(
      sourceTable,
      options?.kind ?? 'bar',
      captionText,
    );
    if (png === null) {
      enqueueErrorSnackBar({
        message: 'No numeric columns to plot — add a data table first',
      });
      return false;
    }
    await createOneRecord({
      name: deriveFigureNameFromCaption(captionText) || 'Chart',
      manuscriptId,
      assetKind: 'FIGURE',
      placement,
      refKey: uniqueFigureKey(
        refKeyBase,
        figures.map((figure) => figure.refKey),
        `chart-${Date.now()}`,
      ),
      caption: captionText,
      imageUrl: png,
      imageSource: isDefined(options?.datasetId) ? 'DATASET' : 'GENERATED',
      tableData: sourceTable,
      ...(isDefined(options?.datasetId)
        ? { datasetId: options.datasetId }
        : {}),
      orderIndex,
    });
    return true;
  };

  const addFigure = async (dataUrl?: string, chartSource?: string) => {
    if (isAdding) return;
    setIsAdding(true);
    try {
      const trimmedCaption = caption.trim();

      if (assetKind === 'CHART') {
        const created = await createChartFigure(
          tableData.trim(),
          trimmedCaption,
          trimmedCaption || 'chart',
          figures.length,
          { kind: chartKind, datasetId: chartDatasetId },
        );
        if (!created) return;
        enqueueSuccessSnackBar({ message: 'Plotted chart from table' });
      } else {
        const refKey = uniqueFigureKey(
          trimmedCaption,
          figures.map((figure) => figure.refKey),
          `asset-${Date.now()}`,
        );
        // A diagram or chart is a figure whose picture is drawn from its source at
        // export time, so it numbers and cross-references like any other.
        const isDiagram = assetKind === 'DIAGRAM' || assetKind === 'GRAPH_KIT';
        await createOneRecord({
          name:
            deriveFigureNameFromCaption(trimmedCaption) || 'Untitled figure',
          manuscriptId,
          assetKind: isDiagram ? 'FIGURE' : assetKind,
          placement,
          refKey,
          caption: trimmedCaption,
          imageUrl: dataUrl ?? imageUrl.trim(),
          imageSource: isDiagram
            ? 'DIAGRAM'
            : isDefined(dataUrl)
              ? 'UPLOAD'
              : imageUrl.trim().length > 0
                ? 'URL'
                : 'NONE',
          ...(assetKind === 'TABLE' ? { tableData: tableData.trim() } : {}),
          ...(assetKind === 'EQUATION'
            ? { equationLatex: equationLatex.trim() }
            : {}),
          ...(isDiagram
            ? { diagramSource: chartSource ?? diagramSource.trim() }
            : {}),
          orderIndex: figures.length,
        });
        enqueueSuccessSnackBar({
          message: isDiagram
            ? 'Added figure'
            : `Added ${assetKind.toLowerCase()}`,
        });
      }

      setCaption('');
      setImageUrl('');
      setTableData('');
      setEquationLatex('');
      setDiagramSource('');
      setChartDatasetId(null);
      setTableEditorVersion((version) => version + 1);
      setIsCreateFormOpen(false);
      onChanged();
    } catch {
      enqueueErrorSnackBar({
        message:
          assetKind === 'GRAPH_KIT'
            ? 'Could not add chart'
            : `Could not add ${assetKind.toLowerCase()}`,
      });
    } finally {
      setIsAdding(false);
    }
  };

  // Plot an existing table figure as a new chart figure.
  const plotExistingTable = async (figure: FigureLike) => {
    if (isAdding) return;
    setIsAdding(true);
    try {
      const created = await createChartFigure(
        figure.tableData ?? '',
        `Chart — ${figure.caption || figure.name || 'table'}`,
        `chart-${figure.refKey ?? figure.id}`,
        figures.length,
        { kind: chartKind, datasetId: figure.datasetId ?? null },
      );
      if (created) {
        enqueueSuccessSnackBar({ message: 'Plotted chart from table' });
        onChanged();
      }
    } catch {
      enqueueErrorSnackBar({ message: 'Could not plot chart from table' });
    } finally {
      setIsAdding(false);
    }
  };

  const selectChartDataset = (datasetId: string | null) => {
    setChartDatasetId(datasetId);
    if (datasetId === null) return;
    const dataset = plottableDatasets.find(
      (candidate) => candidate.id === datasetId,
    );
    if (dataset === undefined) return;
    setTableData(dataset.dataGrid ?? '');
    setTableEditorVersion((version) => version + 1);
  };

  const replaceFigureImage = async (figure: FigureLike, file: File) => {
    try {
      const imageDataUrl = await fileToDataUrl(file);
      await persistFigure(figure, {
        imageUrl: imageDataUrl,
        imageSource: 'UPLOAD',
      });
    } catch {
      enqueueErrorSnackBar({ message: 'Could not replace figure image' });
    }
  };

  return (
    <StyledPanel>
      <StyledResearchActionBar>
        <Button
          title={isCreateFormOpen ? 'Cancel' : 'Add figure or table'}
          Icon={isCreateFormOpen ? undefined : IconPlus}
          variant={isCreateFormOpen ? 'secondary' : 'primary'}
          accent={isCreateFormOpen ? 'default' : 'blue'}
          size="medium"
          onClick={() => setIsCreateFormOpen((isOpen) => !isOpen)}
        />
        {toolbarActions}
      </StyledResearchActionBar>
      {toolbarForm}

      {isCreateFormOpen ? (
        <ManuscriptFigureCreateForm
          caption={caption}
          assetKind={assetKind}
          placement={placement}
          imageUrl={imageUrl}
          tableData={tableData}
          equationLatex={equationLatex}
          diagramSource={diagramSource}
          tableStyle={tableStyle}
          style={style}
          tableEditorVersion={tableEditorVersion}
          chartKind={chartKind}
          chartDatasets={plottableDatasets}
          chartDatasetId={chartDatasetId}
          isAdding={isAdding}
          onCaptionChange={setCaption}
          onAssetKindChange={setAssetKind}
          onPlacementChange={setPlacement}
          onImageUrlChange={setImageUrl}
          onTableDataChange={setTableData}
          onEquationLatexChange={setEquationLatex}
          onDiagramSourceChange={setDiagramSource}
          onChartKindChange={setChartKind}
          onChartDatasetChange={selectChartDataset}
          onAdd={() => {
            void addFigure();
          }}
          onAddChart={(source) => {
            void addFigure(undefined, source);
          }}
          onUpload={(file) => {
            void fileToDataUrl(file)
              .then((dataUrl) => addFigure(dataUrl))
              .catch(() =>
                enqueueErrorSnackBar({ message: 'Could not read that file' }),
              );
          }}
        />
      ) : null}

      {numbered.length === 0 && !isCreateFormOpen ? (
        <ResearchEmptyState title="No figures, tables or equations yet">
          Add one above, or bring them in with a document from the Write tab.
          Each gets its number by itself, and the text refers to it by its key.
        </ResearchEmptyState>
      ) : null}
      {numbered.length > 0 ? (
        <ManuscriptAssetFilter
          filter={filter}
          kinds={[
            ...new Set(numbered.map((figure) => figure.assetKind ?? 'FIGURE')),
          ]}
          shownCount={shown.length}
          totalCount={numbered.length}
          problemCount={problemCount}
          onChange={setFilter}
        />
      ) : null}

      <div>
        {shown.map((figure) => {
          const peers = orderedPeers(figure);
          const peerIndex = peers.findIndex(
            (candidate) => candidate.id === figure.id,
          );
          return (
            <ManuscriptFigureListItem
              key={figure.id}
              figure={figure}
              sections={sections}
              title={readableAssetTitle(figure, numbered)}
              problems={findAssetProblems(figure, mentionedIds)}
              peerIndex={peerIndex}
              peerCount={peers.length}
              isAdding={isAdding}
              isExpanded={expandedFigureId === figure.id}
              tableStyle={tableStyle}
              style={style}
              onToggle={() =>
                setExpandedFigureId((currentId) =>
                  currentId === figure.id ? null : figure.id,
                )
              }
              onCopyReference={() =>
                copyToken(
                  `[#${figure.refKey ?? figure.id}]`,
                  'Paste it into the text to refer to this.',
                )
              }
              onCopyPlacement={() =>
                copyToken(
                  assetPlacementMarker(figure.refKey ?? figure.id),
                  'Paste it into the text to print this there.',
                )
              }
              onSelectSection={onSelectSection}
              onPersist={(values) => persistFigure(figure, values)}
              onDelete={() => deleteFigure(figure)}
              onMove={(direction) => moveFigure(figure, direction)}
              onPlotTable={() => {
                void plotExistingTable(figure);
              }}
              onReplaceImage={(file) => {
                void replaceFigureImage(figure, file);
              }}
              onChangeReferenceKey={(refKey) =>
                changeFigureReferenceKey(figure, refKey)
              }
              onFigureStyleChange={saveFigureStyle}
            />
          );
        })}
      </div>
    </StyledPanel>
  );
};
