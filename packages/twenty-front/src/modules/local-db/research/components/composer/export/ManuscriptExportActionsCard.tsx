import { styled } from '@linaria/react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchStatus } from '@/local-db/research/components/interface/ResearchStatus';
import { ManuscriptSubmissionReadinessPanel } from '@/local-db/research/components/ManuscriptSubmissionReadinessPanel';
import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { type ManuscriptExporter } from '@/local-db/research/manuscript/manuscriptExport';
import {
  type SubmissionCheckTarget,
  type SubmissionReadiness,
} from '@/local-db/research/manuscript/manuscriptSubmission';

type ExportOption = {
  isIncluded: boolean;
  onChange: (isIncluded: boolean) => void;
};

type ManuscriptExportActionsCardProps = {
  activeExportId: string | null;
  isPreparing?: boolean;
  preparationError?: string | null;
  onRetryCitationFormatting?: () => void;
  exporters: ManuscriptExporter[];
  readiness: SubmissionReadiness;
  warnings: string[];
  onExport: (exporterId: string) => void;
  onPortableResearchExport: () => void;
  // Absent when this app keeps no history to include.
  historyOption?: ExportOption;
  // Absent when the paper has no comments.
  commentsOption?: { count: number; word: ExportOption; zip: ExportOption };
  reviewsOption?: ExportOption;
  // Absent for a journal with a package of its own, which has its own card.
  onSubmissionPackageExport?: () => void;
  onNavigateToFix?: (target: SubmissionCheckTarget, sectionId?: string) => void;
};

type ExportAction = {
  id: string;
  label: string;
  busyLabel: string;
  description: string;
  onClick: () => void;
  disabled?: boolean;
};

const EXPORTER_PRESENTATION: Record<
  string,
  { label: string; description: string }
> = {
  'blocknote-docx': {
    label: 'Word (.docx)',
    description:
      'Editable document for a co-author or a journal. Bring it back with comments and changes under Word review.',
  },
  'blocknote-pdf': {
    label: 'PDF',
    description: 'Print-ready preview using the selected journal formatting.',
  },
  'self-contained-html': {
    label: 'HTML (self-contained)',
    description:
      'One file that opens offline: typeset equations, linked citations, and switchable table designs.',
  },
  'markdown-bundle': {
    label: 'Markdown bundle',
    description: 'Pandoc-ready manuscript with its structured bibliography.',
  },
};

const StyledActions = styled.div`
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-direction: column;
`;

const StyledAction = styled.div`
  align-items: center;
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  gap: ${themeCssVariables.spacing[3]};
  justify-content: space-between;
  padding: ${themeCssVariables.spacing[3]} 0;
`;

const StyledActionCopy = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
  min-width: 0;
`;

const StyledActionTitle = styled.div`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.md};
  font-weight: ${themeCssVariables.font.weight.medium};
`;

const StyledActionDescription = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
`;

const StyledOption = styled.label`
  align-items: flex-start;
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  font-size: ${themeCssVariables.font.size.xs};
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledWarningList = styled.div`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};

  & > ul {
    display: flex;
    flex-direction: column;
    gap: ${themeCssVariables.spacing[1]};
    margin: ${themeCssVariables.spacing[2]} 0 0;
    overflow-wrap: anywhere;
    padding-left: ${themeCssVariables.spacing[5]};
  }
`;

export const ManuscriptExportActionsCard = ({
  activeExportId,
  isPreparing = false,
  preparationError = null,
  onRetryCitationFormatting,
  exporters,
  readiness,
  warnings,
  onExport,
  onPortableResearchExport,
  historyOption,
  commentsOption,
  reviewsOption,
  onSubmissionPackageExport,
  onNavigateToFix,
}: ManuscriptExportActionsCardProps) => {
  const citationCheck = readiness.checks.find(
    (check) => check.id === 'citation-style',
  );
  const includesHistory = historyOption?.isIncluded === true;
  const commentCount =
    commentsOption?.count === 1
      ? 'one comment'
      : `${commentsOption?.count ?? 0} comments`;
  const actions: ExportAction[] = [
    ...exporters.map((exporter) => ({
      id: exporter.id,
      label: EXPORTER_PRESENTATION[exporter.id]?.label ?? exporter.label,
      busyLabel: 'Exporting…',
      description:
        EXPORTER_PRESENTATION[exporter.id]?.description ??
        `${exporter.formats.join(', ')} export${exporter.offline ? ' · available offline' : ''}.`,
      onClick: () => onExport(exporter.id),
    })),
    {
      id: 'portable-research',
      label: 'Portable research ZIP',
      busyLabel: 'Packaging…',
      description:
        'Re-importable research package with sections, figures, references, and settings.',
      onClick: onPortableResearchExport,
    },
    ...(onSubmissionPackageExport === undefined
      ? []
      : [
          {
            id: 'submission-package',
            label: 'Submission package',
            busyLabel: 'Packaging…',
            description: readiness.ready
              ? 'Journal-ready ZIP with the manuscript, materials, figures, and readiness manifest.'
              : `Resolve ${readiness.errorCount} required item${readiness.errorCount === 1 ? '' : 's'} before creating the submission package.`,
            onClick: onSubmissionPackageExport,
            disabled: !readiness.ready,
          },
        ]),
  ];

  return (
    <StyledExportCard>
      <StyledExportCardHeader>
        <StyledExportCardTitle>Download the paper</StyledExportCardTitle>
        <StyledExportCardDescription>
          In the format needed for review, handoff, or submission.
        </StyledExportCardDescription>
      </StyledExportCardHeader>
      {preparationError !== null ? (
        <div role="alert">Could not prepare export: {preparationError}</div>
      ) : isPreparing ? (
        <div role="status">Checking requested citation style…</div>
      ) : citationCheck !== undefined ? (
        <div role={citationCheck.severity === 'ERROR' ? 'alert' : 'status'}>
          {citationCheck.detail}
        </div>
      ) : null}
      {(citationCheck?.severity === 'ERROR' || preparationError !== null) &&
      onRetryCitationFormatting !== undefined ? (
        <Button
          title="Recheck citation formatting"
          variant="secondary"
          size="medium"
          disabled={isPreparing || activeExportId !== null}
          onClick={onRetryCitationFormatting}
        />
      ) : null}
      <StyledActions>
        {actions.map((action, index) => (
          <StyledAction key={action.id}>
            <StyledActionCopy>
              <StyledActionTitle>{action.label}</StyledActionTitle>
              <StyledActionDescription>
                {action.description}
              </StyledActionDescription>
              {action.id === 'blocknote-docx' &&
              commentsOption !== undefined ? (
                <StyledOption>
                  <input
                    type="checkbox"
                    checked={commentsOption.word.isIncluded}
                    disabled={activeExportId !== null}
                    onChange={(event) =>
                      commentsOption.word.onChange(event.target.checked)
                    }
                  />
                  Include the {commentCount} with names and replies, as comments
                  in Word. Leave this off for a journal.
                </StyledOption>
              ) : null}
              {action.id === 'portable-research' &&
              commentsOption !== undefined ? (
                <StyledOption>
                  <input
                    type="checkbox"
                    checked={commentsOption.zip.isIncluded || includesHistory}
                    disabled={activeExportId !== null || includesHistory}
                    onChange={(event) =>
                      commentsOption.zip.onChange(event.target.checked)
                    }
                  />
                  {includesHistory
                    ? `The ${commentCount} go along, because save points hold them too.`
                    : `Include the ${commentCount}. Anyone you send the ZIP to can then read what was said about the paper.`}
                </StyledOption>
              ) : null}
              {action.id === 'portable-research' &&
              historyOption !== undefined ? (
                <StyledOption>
                  <input
                    type="checkbox"
                    checked={historyOption.isIncluded}
                    disabled={activeExportId !== null}
                    onChange={(event) =>
                      historyOption.onChange(event.target.checked)
                    }
                  />
                  Include the paper’s save points. Anyone you send the ZIP to
                  can then read earlier versions, and the comments kept in them.
                </StyledOption>
              ) : null}
              {action.id === 'portable-research' &&
              reviewsOption !== undefined ? (
                <StyledOption>
                  <input
                    type="checkbox"
                    checked={reviewsOption.isIncluded}
                    disabled={activeExportId !== null}
                    onChange={(event) =>
                      reviewsOption.onChange(event.target.checked)
                    }
                  />
                  Include submissions, reviewer comments and replies. Reviews
                  are confidential: only for someone who may read them.
                </StyledOption>
              ) : null}
            </StyledActionCopy>
            <Button
              title={
                activeExportId === action.id ? action.busyLabel : action.label
              }
              variant={index === 0 ? 'primary' : 'secondary'}
              accent={index === 0 ? 'blue' : 'default'}
              size="medium"
              disabled={
                activeExportId !== null ||
                isPreparing ||
                preparationError !== null ||
                action.disabled === true
              }
              onClick={action.onClick}
            />
          </StyledAction>
        ))}
      </StyledActions>
      {onSubmissionPackageExport === undefined ? null : (
        <ManuscriptSubmissionReadinessPanel
          readiness={readiness}
          onNavigate={onNavigateToFix}
        />
      )}
      {warnings.length > 0 ? (
        <StyledWarningList>
          <ResearchStatus kind="problem">
            {warnings.length} formatting issue
            {warnings.length === 1 ? '' : 's'} to review
          </ResearchStatus>
          <ul>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </StyledWarningList>
      ) : null}
    </StyledExportCard>
  );
};
