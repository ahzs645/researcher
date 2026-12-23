import { Button } from 'twenty-ui/input';

import { type ManuscriptRecord } from '@/local-db/research/components/composer/manuscriptComposerData';
import {
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

import {
  contributionStatement,
  submissionAuthors,
} from '@/local-db/research/submission/contributorDetails';
import { type useSubmissionRecords } from '@/local-db/research/submission/hooks/useSubmissionRecords';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { hasOptionMark } from '@/local-db/research/word-review/hiddenText';
import { printedSectionText } from '@/local-db/research/submission/printedSectionText';
import { type JournalPackageDefinition } from '@/local-db/research/submission/journalPackageDefinition';
import {
  journalStatementStates,
  statementForSection,
  type StatementState,
} from '@/local-db/research/submission/journalStatements';
import {
  availabilityStatement,
  parseResearchAssets,
  RESEARCH_ASSET_KINDS,
} from '@/local-db/research/submission/researchAssets';
import { statementPlaceholder } from '@/local-db/research/submission/submissionPlaceholders';
import {
  StyledActions,
  StyledBadge,
  StyledCard,
  StyledCardTitle,
  StyledHint,
  StyledQuote,
  StyledRow,
  StyledRowCopy,
  StyledRows,
  StyledRowTitle,
} from './submissionCardStyles';

type StatementsCardProps = {
  manuscript: ManuscriptRecord;
  sections: SectionLike[];
  references: ReferenceLike[];
  definition: JournalPackageDefinition;
  records: ReturnType<typeof useSubmissionRecords>;
  onOpenSection: (sectionId: string) => void;
};

const stateLabel = ({
  statement,
  text,
  placeholders,
  sectionId,
  coveredBy,
}: StatementState): { label: string; tone?: string } => {
  if (statement.need === 'JOURNAL') return { label: 'Written by the journal' };
  if (coveredBy !== undefined) return { label: `In “${coveredBy}”` };
  if (placeholders.length > 0)
    return { label: 'To be written', tone: 'danger' };
  if (text.length > 0) return { label: 'In the paper', tone: 'good' };
  if (sectionId !== undefined) return { label: 'Empty', tone: 'danger' };
  return statement.need === 'REQUIRED'
    ? { label: 'Missing', tone: 'danger' }
    : statement.need === 'EXPECTED'
      ? { label: 'Missing', tone: 'warning' }
      : statement.need === 'IF_USED'
        ? { label: 'Only if there is any' }
        : { label: 'Optional' };
};

export const StatementsCard = ({
  manuscript,
  sections,
  references,
  definition,
  records,
  onOpenSection,
}: StatementsCardProps) => {
  const assets = parseResearchAssets(manuscript.researchAssets);
  const { printedSections, offPartIds, text: textContext } = usePaperData();
  const states = journalStatementStates(
    printedSections,
    definition.statements,
    printedSectionText({ content: manuscript.competingInterests }, textContext),
  );
  const switchedOffSection = ({ statement }: StatementState) =>
    sections.find(
      (section) =>
        offPartIds.has(section.id) &&
        statementForSection(section, definition.statements) === statement,
    );
  // Put together from what the author filled in, for them to take or leave.
  const suggestionFor = ({ statement }: StatementState): string => {
    if (statement.sectionType === 'AUTHOR_CONTRIBUTIONS') {
      return contributionStatement(submissionAuthors(manuscript));
    }
    if (statement.standardText !== undefined) return statement.standardText;
    const kind = RESEARCH_ASSET_KINDS.find(
      (candidate) => candidate.statement === statement.heading,
    )?.value;
    return kind === undefined
      ? ''
      : availabilityStatement(
          assets.filter((asset) => asset.kind === kind),
          references,
        );
  };

  return (
    <StyledCard>
      <StyledCardTitle>Closing statements</StyledCardTitle>
      <StyledHint>
        In the order the journal prints them. Your own sections can stay where
        they are: the package puts them in this order and under these headings.
      </StyledHint>
      <StyledRows>
        {states.map((state) => {
          const { statement, sectionId, text, placeholders, heading } = state;
          const offSection =
            sectionId === undefined && text.length === 0
              ? switchedOffSection(state)
              : undefined;
          const { label, tone } =
            offSection === undefined
              ? stateLabel(state)
              : {
                  label: `Switched off with “${textContext.groupName(offSection.optionalGroup ?? '')}”`,
                  tone: statement.need === 'REQUIRED' ? 'danger' : 'warning',
                };
          const section =
            offSection ?? sections.find(({ id }) => id === sectionId);
          // A section that only looks empty, because its words are switched
          // off, must not be written over.
          const isOwnSection =
            section !== undefined &&
            section.name === heading &&
            offSection === undefined &&
            !hasOptionMark(section.content ?? '');
          const isOpen = text.length === 0 || placeholders.length > 0;
          const suggestion =
            isOpen && statement.need !== 'JOURNAL' && !state.coveredBy
              ? suggestionFor(state)
              : '';
          const canAdd =
            section === undefined &&
            statement.need !== 'JOURNAL' &&
            text.length === 0 &&
            state.coveredBy === undefined;
          return (
            <StyledRow key={statement.heading}>
              <StyledRowCopy>
                <StyledActions>
                  <StyledRowTitle>{statement.heading}</StyledRowTitle>
                  <StyledBadge data-tone={tone}>{label}</StyledBadge>
                </StyledActions>
                {isOpen && statement.hint !== undefined ? (
                  <StyledHint>{statement.hint}</StyledHint>
                ) : null}
                {suggestion.length > 0 ? (
                  <StyledQuote>{suggestion}</StyledQuote>
                ) : null}
              </StyledRowCopy>
              <StyledActions>
                {suggestion.length > 0 &&
                (canAdd || (section !== undefined && isOwnSection)) ? (
                  <Button
                    title="Use this text"
                    ariaLabel={`Use this text for ${statement.heading}`}
                    variant="secondary"
                    size="medium"
                    onClick={() =>
                      void (section === undefined
                        ? records.addStatement(statement, suggestion)
                        : records.saveSectionText(section, suggestion))
                    }
                  />
                ) : null}
                {canAdd ? (
                  <Button
                    title="Add section"
                    ariaLabel={`Add section ${statement.heading}`}
                    variant="secondary"
                    size="medium"
                    onClick={() =>
                      void records.addStatement(
                        statement,
                        statementPlaceholder(statement.heading),
                      )
                    }
                  />
                ) : null}
                {section !== undefined ? (
                  <Button
                    title="Open"
                    ariaLabel={`Open ${statement.heading}`}
                    variant="tertiary"
                    size="small"
                    onClick={() => onOpenSection(section.id)}
                  />
                ) : null}
              </StyledActions>
            </StyledRow>
          );
        })}
      </StyledRows>
    </StyledCard>
  );
};
