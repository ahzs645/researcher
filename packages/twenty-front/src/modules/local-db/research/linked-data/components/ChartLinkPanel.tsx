import { useState } from 'react';
import { IconLink } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';

import { ResearchSidePanel } from '@/local-db/research/components/interface/ResearchSidePanel';
import { ResearchSidePanelButton } from '@/local-db/research/components/interface/ResearchSidePanelButton';
import { chartLinkStates } from '@/local-db/research/linked-data/chartLinkState';
import {
  parseDataLinks,
  type SeriesLink,
} from '@/local-db/research/linked-data/chartLinkTypes';
import {
  readChartPanels,
  seriesLabel,
} from '@/local-db/research/linked-data/chartSeries';
import { DataChangePreview } from '@/local-db/research/linked-data/components/DataChangePreview';
import {
  StyledDataHint,
  StyledDataItem,
  StyledDataList,
  StyledDataName,
  StyledDataProblem,
  StyledDataRow,
  StyledDataSpacer,
  StyledDataStack,
  StyledDataText,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { SeriesLinkForm } from '@/local-db/research/linked-data/components/SeriesLinkForm';
import { describeFilters } from '@/local-db/research/linked-data/dataFilters';
import {
  describeDataError,
  usePaperDataChange,
} from '@/local-db/research/linked-data/hooks/usePaperDataChange';
import { type DataChangeResult } from '@/local-db/research/linked-data/planDataChange';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';

const LINKED_DATA_PANEL_ID = 'linked-data';

type ChartLinkPanelProps = {
  figure: FigureLike;
};

type SeriesPlace = { panel: number; series: number };

const isPlace = (place: SeriesPlace, panel: number, series: number) =>
  place.panel === panel && place.series === series;

// Which columns each series of a chart is drawn from.
export const ChartLinkPanel = ({ figure }: ChartLinkPanelProps) => {
  const { datasets, allDatasets } = usePaperData();
  const { isAvailable, planLinks, applyChange } = usePaperDataChange();
  const [edited, setEdited] = useState<SeriesPlace | null>(null);
  const [result, setResult] = useState<DataChangeResult | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const panels = readChartPanels(figure.diagramSource) ?? [];
  const states = chartLinkStates(figure, datasets);
  // A link follows its series; one whose series is gone keeps its old place.
  const links = parseDataLinks(figure.dataLinks).map((link, index) => ({
    ...link,
    series: states[index]?.series ?? link.series,
  }));

  if (!isAvailable || panels.every((panel) => panel === undefined)) return null;

  const plan = async (nextLinks: SeriesLink[]) => {
    setIsBusy(true);
    try {
      setResult(await planLinks(figure.id, nextLinks));
    } catch (error) {
      setResult({
        status: 'REFUSED',
        problems: [
          describeDataError(error, 'The changes could not be worked out.'),
        ],
      });
    } finally {
      setIsBusy(false);
    }
  };

  const without = ({ panel, series }: SeriesPlace) =>
    links.filter((link) => !isPlace(link, panel, series));

  const close = () => {
    setResult(null);
    setEdited(null);
  };

  const apply = async () => {
    if (result?.status !== 'READY') return;
    setIsBusy(true);
    const isDone = await applyChange(
      result.plan.records,
      `Changed the data links of #${figure.refKey?.trim() || figure.id}`,
    );
    setIsBusy(false);
    // One that was refused no longer holds, so its preview goes as well.
    if (isDone) close();
    else setResult(null);
  };

  const gone = states.filter(({ series }) => series === undefined);
  return (
    <>
      <ResearchSidePanelButton
        panelId={LINKED_DATA_PANEL_ID}
        title={
          links.length > 0 ? `Linked data (${links.length})` : 'Linked data'
        }
        Icon={IconLink}
      />
      <ResearchSidePanel
        panelId={LINKED_DATA_PANEL_ID}
        title="Linked data"
        subject={`Which columns each series of #${figure.refKey?.trim() || figure.id} is drawn from`}
        isWide
      >
        <StyledDataStack>
          <StyledDataHint>
            A linked series is drawn from columns of a table in the Data tab,
            and is drawn again when those data are replaced. The chart keeps a
            copy of its values.
          </StyledDataHint>
          {gone.map(({ link, problem }) => (
            <StyledDataRow key={`${link.panel}/${link.series}`}>
              <StyledDataProblem>{problem}</StyledDataProblem>
              <Button
                title="Remove this link"
                variant="secondary"
                size="medium"
                disabled={isBusy}
                onClick={() => void plan(without(link))}
              />
            </StyledDataRow>
          ))}
          <StyledDataList>
            {panels.flatMap((panel, panelIndex) =>
              (panel?.series ?? []).map((series, index) => {
                const place = links.findIndex((link) =>
                  isPlace(link, panelIndex, index),
                );
                const link = links[place];
                const state = states[place];
                const isEditing =
                  edited !== null && isPlace(edited, panelIndex, index);
                const label = `${panels.length > 1 ? `(${String.fromCharCode(97 + panelIndex)}) ` : ''}${seriesLabel(series, index)}`;
                return (
                  <StyledDataItem key={`${panelIndex}/${index}`}>
                    <StyledDataRow>
                      <StyledDataName>{label}</StyledDataName>
                      <StyledDataSpacer />
                      {!isEditing ? (
                        <Button
                          title={
                            link === undefined ? 'Link to data…' : 'Change…'
                          }
                          ariaLabel={`${link === undefined ? 'Link to data' : 'Change'}: ${label}`}
                          variant="tertiary"
                          size="small"
                          disabled={isBusy || result?.status === 'READY'}
                          onClick={() => {
                            setResult(null);
                            setEdited({ panel: panelIndex, series: index });
                          }}
                        />
                      ) : null}
                      {link !== undefined && !isEditing ? (
                        <Button
                          title="Unlink"
                          ariaLabel={`Unlink ${label}`}
                          variant="tertiary"
                          size="small"
                          disabled={isBusy || result?.status === 'READY'}
                          onClick={() => void plan(without(link))}
                        />
                      ) : null}
                    </StyledDataRow>
                    {link !== undefined ? (
                      <StyledDataHint>
                        {allDatasets.find(({ id }) => id === link.datasetId)
                          ?.name ?? 'Data that are gone'}
                        : {link.x} → {link.y}
                        {link.filters.length > 0
                          ? `, where ${describeFilters(link.filters)}`
                          : ''}
                      </StyledDataHint>
                    ) : (
                      <StyledDataHint>
                        Not linked. {series.points.length} points typed or
                        pasted in the chart.
                      </StyledDataHint>
                    )}
                    {state?.isOutdated === true ? (
                      <StyledDataProblem>
                        Drawn from an earlier version of its data. Update it in
                        the Data tab.
                      </StyledDataProblem>
                    ) : null}
                    {state?.isEdited === true ? (
                      <StyledDataProblem>
                        Edited by hand since it was linked, so it no longer
                        shows what its data hold.
                      </StyledDataProblem>
                    ) : null}
                    {state?.problem !== undefined ? (
                      <StyledDataProblem>{state.problem}</StyledDataProblem>
                    ) : null}
                    {isEditing && result?.status !== 'READY' ? (
                      <SeriesLinkForm
                        link={
                          link ?? {
                            panel: panelIndex,
                            series: index,
                            seriesName: series.name ?? '',
                            datasetId: '',
                            x: '',
                            y: '',
                            filters: [],
                            input: '',
                            drawn: '',
                          }
                        }
                        hasCategories={panel?.options.categories !== undefined}
                        isStacked={panel?.isStacked === true}
                        isBusy={isBusy}
                        onSubmit={(next) =>
                          void plan([
                            ...without({ panel: panelIndex, series: index }),
                            next,
                          ])
                        }
                        onCancel={close}
                      />
                    ) : null}
                  </StyledDataItem>
                );
              }),
            )}
          </StyledDataList>
          {result?.status === 'REFUSED'
            ? result.problems.map((problem) => (
                <StyledDataProblem key={problem} role="alert">
                  {problem}
                </StyledDataProblem>
              ))
            : null}
          {result?.status === 'READY' ? (
            <>
              <DataChangePreview plan={result.plan} />
              <StyledDataText>
                Save this to the chart? Nothing has been written yet.
              </StyledDataText>
              <StyledDataRow>
                <Button
                  title="Save the link"
                  variant="primary"
                  accent="blue"
                  size="medium"
                  disabled={isBusy}
                  onClick={() => void apply()}
                />
                <Button
                  title="Back"
                  variant="secondary"
                  size="medium"
                  disabled={isBusy}
                  onClick={() => setResult(null)}
                />
              </StyledDataRow>
            </>
          ) : null}
        </StyledDataStack>
      </ResearchSidePanel>
    </>
  );
};
