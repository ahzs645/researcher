import { styled } from '@linaria/react';
import { useEffect, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { getBridgeDatabaseNames } from '@/local-db/data-source/bridgeDatabaseNames';
import { downloadExportFile } from '@/local-db/research/manuscript/manuscriptExport';
import { buildBridgeWorkspaceCopy } from '@/local-db/twenty-local/buildBridgeWorkspaceCopy';
import { type ResearchSeedMode } from '@/local-db/twenty-local/getResearchSeedMode';
import {
  type BridgeDatabaseSummary,
  summarizeBridgeDatabase,
} from '@/local-db/twenty-local/readBridgeDatabase';
import {
  getBridgeHistoryDatabaseName,
  RESET_CONFIRMATION_WORD,
} from '@/local-db/twenty-local/resetBridgeWorkspace';
import { BaseThemeProvider } from '@/ui/theme/components/BaseThemeProvider';

const LISTED_PAPERS = 8;

type BridgeResetPageProps = {
  initialMode: ResearchSeedMode;
  onCancel: () => void;
  onErase: (mode: ResearchSeedMode) => Promise<void>;
};

type SummaryState =
  | { status: 'LOADING' }
  | { status: 'FAILED' }
  | {
      status: 'READY';
      summaries: Record<ResearchSeedMode, BridgeDatabaseSummary | null>;
    };

const StyledMain = styled.main`
  align-items: center;
  background: ${themeCssVariables.background.tertiary};
  box-sizing: border-box;
  display: flex;
  justify-content: center;
  min-height: 100vh;
  padding: ${themeCssVariables.spacing[6]};
`;

const StyledCard = styled.section`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  font-family: ${themeCssVariables.font.family};
  font-size: ${themeCssVariables.font.size.md};
  gap: ${themeCssVariables.spacing[4]};
  line-height: 1.5;
  max-width: 520px;
  padding: ${themeCssVariables.spacing[8]};
  width: 100%;

  & h1 {
    font-size: ${themeCssVariables.font.size.xl};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin: 0;
  }

  & p,
  & ul {
    margin: 0;
  }

  & ul {
    padding-left: ${themeCssVariables.spacing[5]};
  }
`;

const StyledChoices = styled.fieldset`
  border: 0;
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  margin: 0;
  padding: 0;
`;

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledConfirmation = styled.label`
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  padding-top: ${themeCssVariables.spacing[4]};

  & input {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    color: ${themeCssVariables.font.color.primary};
    font: inherit;
    max-width: 200px;
    padding: ${themeCssVariables.spacing[2]};
  }
`;

const StyledProblem = styled.p`
  color: ${themeCssVariables.font.color.danger};
`;

const countOf = (count: number, singular: string): string =>
  `${count} ${singular}${count === 1 ? '' : 's'}`;

const ErasedContent = ({ summary }: { summary: BridgeDatabaseSummary }) => {
  const { paperNames } = summary;

  return (
    <>
      <p>
        <strong>{countOf(paperNames.length, 'paper')}</strong> will be erased
        from this browser, with {countOf(summary.sectionCount, 'section')},{' '}
        {countOf(summary.figureCount, 'figure or table').replace(
          'figure or tables',
          'figures and tables',
        )}
        , {countOf(summary.referenceCount, 'reference')},{' '}
        {countOf(summary.savePointCount, 'save point')} and everything else kept
        there. This cannot be undone.
      </p>
      {paperNames.length > 0 ? (
        <ul>
          {paperNames.slice(0, LISTED_PAPERS).map((name, index) => (
            <li key={`${index}-${name}`}>{name}</li>
          ))}
          {paperNames.length > LISTED_PAPERS ? (
            <li>and {paperNames.length - LISTED_PAPERS} more</li>
          ) : null}
        </ul>
      ) : null}
    </>
  );
};

export const BridgeResetPage = ({
  initialMode,
  onCancel,
  onErase,
}: BridgeResetPageProps) => {
  const [mode, setMode] = useState(initialMode);
  const [summaryState, setSummaryState] = useState<SummaryState>({
    status: 'LOADING',
  });
  const [confirmation, setConfirmation] = useState('');
  const [activity, setActivity] = useState<'COPYING' | 'ERASING' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const summarize = (candidate: ResearchSeedMode) =>
      summarizeBridgeDatabase(
        getBridgeDatabaseNames(candidate).records,
        getBridgeHistoryDatabaseName(candidate),
      );
    Promise.all([summarize('blank'), summarize('demo')])
      .then(([blank, demo]) => {
        if (isMounted) {
          setSummaryState({ status: 'READY', summaries: { blank, demo } });
        }
      })
      .catch(() => {
        if (isMounted) setSummaryState({ status: 'FAILED' });
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const summaries =
    summaryState.status === 'READY' ? summaryState.summaries : null;
  const summary = summaries?.[mode] ?? null;
  const targetName = mode === 'demo' ? 'the demo' : 'your workspace';

  const downloadCopy = async () => {
    setActivity('COPYING');
    setProblem(null);
    setNotice(null);
    try {
      const copy = await buildBridgeWorkspaceCopy(
        getBridgeDatabaseNames(mode).records,
      );
      const filename = `researcher-${mode === 'demo' ? 'demo' : 'workspace'}-${new Date().toISOString().slice(0, 10)}.zip`;
      downloadExportFile({
        filename,
        mimeType: 'application/zip',
        content: new Blob([new Uint8Array(copy).buffer], {
          type: 'application/zip',
        }),
      });
      setNotice(
        `Downloading ${filename}. Open it before you erase anything. It does not hold save points.`,
      );
    } catch {
      setProblem('The copy could not be made. Nothing was erased.');
    } finally {
      setActivity(null);
    }
  };

  const erase = async () => {
    setActivity('ERASING');
    setProblem(null);
    try {
      await onErase(mode);
    } catch {
      setProblem(
        `Not everything in ${targetName} could be erased. Close other Researcher tabs and try again.`,
      );
      setActivity(null);
    }
  };

  return (
    <BaseThemeProvider>
      <StyledMain>
        <StyledCard>
          <h1>Erase {targetName}?</h1>

          {summaries?.demo !== null && summaries !== null ? (
            <StyledChoices>
              <label>
                <input
                  type="radio"
                  name="erase-target"
                  checked={mode === 'blank'}
                  onChange={() => setMode('blank')}
                />{' '}
                My workspace (
                {countOf(summaries.blank?.paperNames.length ?? 0, 'paper')})
              </label>
              <label>
                <input
                  type="radio"
                  name="erase-target"
                  checked={mode === 'demo'}
                  onChange={() => setMode('demo')}
                />{' '}
                Only the demo (
                {countOf(summaries.demo?.paperNames.length ?? 0, 'paper')})
              </label>
            </StyledChoices>
          ) : null}

          {summaryState.status === 'LOADING' ? (
            <p>Looking at what is stored…</p>
          ) : summaryState.status === 'FAILED' ? (
            <StyledProblem>
              What is stored here could not be read, so this page cannot say
              what would be lost. Your papers may still be intact.
            </StyledProblem>
          ) : summary === null ? (
            <p>There is nothing stored here to erase.</p>
          ) : (
            <ErasedContent summary={summary} />
          )}

          <StyledActions>
            <Button
              title="Keep everything"
              variant="primary"
              accent="blue"
              onClick={onCancel}
              disabled={activity === 'ERASING'}
            />
            <Button
              title={
                activity === 'COPYING' ? 'Making a copy…' : 'Download a copy'
              }
              variant="secondary"
              onClick={() => void downloadCopy()}
              disabled={activity !== null || summary === null}
            />
          </StyledActions>
          {notice !== null ? <p role="status">{notice}</p> : null}
          {problem !== null ? (
            <StyledProblem role="alert">{problem}</StyledProblem>
          ) : null}

          <StyledConfirmation>
            <span>
              To erase {targetName}, type{' '}
              <strong>{RESET_CONFIRMATION_WORD}</strong>:
            </span>
            <input
              value={confirmation}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </StyledConfirmation>
          <StyledActions>
            <Button
              title={
                activity === 'ERASING' ? 'Erasing…' : `Erase ${targetName}`
              }
              variant="secondary"
              accent="danger"
              onClick={() => void erase()}
              disabled={
                activity !== null ||
                summaryState.status === 'LOADING' ||
                confirmation.trim().toLowerCase() !== RESET_CONFIRMATION_WORD
              }
            />
          </StyledActions>
        </StyledCard>
      </StyledMain>
    </BaseThemeProvider>
  );
};
