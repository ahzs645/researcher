import { styled } from '@linaria/react';
import { type ChangeEvent, useRef, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { useManuscriptDraft } from '@/local-db/research/components/composer/hooks/useManuscriptDraft';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import {
  type FigureLike,
  type JournalStyle,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

import { type useSubmissionRecords } from '@/local-db/research/submission/hooks/useSubmissionRecords';
import { type JournalPackageDefinition } from '@/local-db/research/submission/journalPackageDefinition';
import { statementForSection } from '@/local-db/research/submission/journalStatements';
import { keyFigurePng } from '@/local-db/research/submission/keyFigure';
import {
  AI_DECLARATION_KEY,
  AI_USE_KEY,
  type AiUse,
  KEY_FIGURE_KEY,
  packageAnswers,
  type PackageManuscript,
} from '@/local-db/research/submission/packageDetails';
import { printedSectionText } from '@/local-db/research/submission/printedSectionText';
import {
  StyledActions,
  StyledCard,
  StyledCardTitle,
  StyledField,
  StyledHint,
  StyledLink,
  StyledOption,
  StyledSelect,
  StyledTextarea,
} from './submissionCardStyles';

type PackageAnswersCardProps = {
  manuscript: PackageManuscript;
  sections: SectionLike[];
  figures: FigureLike[];
  style: JournalStyle;
  definition: JournalPackageDefinition;
  records: ReturnType<typeof useSubmissionRecords>;
  onSaveAnswers: (values: Record<string, string>) => Promise<void>;
};

const AI_CHOICES: { value: AiUse; label: string }[] = [
  { value: 'NONE', label: 'No AI tools were used' },
  {
    value: 'LANGUAGE',
    label: 'Only for grammar, spelling or readability. Nothing to declare.',
  },
  {
    value: 'DECLARED',
    label: 'For something else, which is declared in the paper',
  },
];

const StyledKeyFigure = styled.img`
  background: ${themeCssVariables.grayScale.gray1};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  height: 80px;
  object-fit: contain;
  width: 80px;
`;

const SOURCE = 'ai-declaration';

export const PackageAnswersCard = ({
  manuscript,
  sections,
  figures,
  style,
  definition,
  records,
  onSaveAnswers,
}: PackageAnswersCardProps) => {
  const answers = packageAnswers(manuscript, style);
  const { printedSections, offPartIds, text: textContext } = usePaperData();
  const [declaration, setDeclaration] = useState(answers.aiDeclaration);
  // Compared with the record itself, a change from another tab would make the
  // old text here look unsaved.
  const [savedDeclaration, setSavedDeclaration] = useState(
    answers.aiDeclaration,
  );
  const fileInput = useRef<HTMLInputElement>(null);
  const { trackSave } = useManuscriptSaveStatus();
  const { enqueueErrorSnackBar } = useSnackBar();

  const saveAnswers = async (
    values: Record<string, string>,
    source?: string,
  ): Promise<boolean> => {
    try {
      await trackSave(() => onSaveAnswers(values), source);
      return true;
    } catch {
      enqueueErrorSnackBar({ message: 'Could not save your answer' });
      return false;
    }
  };
  const isDeclarationDirty = declaration.trim() !== savedDeclaration;
  const saveDeclaration = async () => {
    if (!isDeclarationDirty) return;
    const answer = declaration.trim();
    if (await saveAnswers({ [AI_DECLARATION_KEY]: answer }, SOURCE)) {
      setSavedDeclaration(answer);
    }
  };
  useManuscriptDraft({
    source: SOURCE,
    value: declaration,
    isDirty: isDeclarationDirty,
    save: saveDeclaration,
  });

  const uploadKeyFigure = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    const url = URL.createObjectURL(file);
    try {
      const picture = await keyFigurePng(url);
      if (picture === null) {
        enqueueErrorSnackBar({ message: 'This file is not a picture' });
        return;
      }
      await saveAnswers({ [KEY_FIGURE_KEY]: picture });
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const acknowledgements = definition.statements.find(
    ({ sectionType }) => sectionType === 'ACKNOWLEDGMENTS',
  );
  const addToAcknowledgements = async () => {
    if (acknowledgements === undefined) return;
    await saveDeclaration();
    const section = sections.find(
      (candidate) =>
        // It would be out of print again at the end of a section that is off.
        !offPartIds.has(candidate.id) &&
        statementForSection(candidate, definition.statements) ===
          acknowledgements,
    );
    await (section === undefined
      ? records.addStatement(acknowledgements, declaration.trim())
      : records.saveSectionText(
          section,
          [section.content?.trim() ?? '', declaration.trim()]
            .filter((part) => part.length > 0)
            .join('\n\n'),
        ));
  };
  const isUploaded = answers.keyFigure.startsWith('data:image/');
  const asksForKeyFigure = definition.stages.some(({ files }) =>
    files.includes('KEY_FIGURE'),
  );

  return (
    <StyledCard>
      {asksForKeyFigure ? (
        <>
          <StyledCardTitle>Key figure</StyledCardTitle>
          <StyledHint>
            The journal shows it beside the paper on its site, very small. It is
            asked for after acceptance.
          </StyledHint>
          <StyledActions>
            {isUploaded ? (
              <StyledKeyFigure src={answers.keyFigure} alt="Key figure" />
            ) : null}
            <StyledSelect
              aria-label="Key figure"
              value={isUploaded ? 'UPLOADED' : answers.keyFigure}
              onChange={(event) =>
                void saveAnswers({ [KEY_FIGURE_KEY]: event.target.value })
              }
            >
              <option value="">Choose a figure</option>
              {isUploaded ? (
                <option value="UPLOADED" disabled>
                  Uploaded picture
                </option>
              ) : null}
              {figures
                .filter(
                  ({ assetKind }) =>
                    assetKind !== 'TABLE' && assetKind !== 'EQUATION',
                )
                .map((figure) => (
                  <option
                    key={figure.id}
                    value={figure.refKey?.trim() || figure.id}
                  >
                    {figure.name || figure.refKey}
                    {offPartIds.has(figure.id) ? ' (switched off)' : ''}
                  </option>
                ))}
            </StyledSelect>
            <Button
              title="Upload a picture"
              variant="secondary"
              size="medium"
              onClick={() => fileInput.current?.click()}
            />
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              aria-label="Key figure file"
              hidden
              onChange={(event) => void uploadKeyFigure(event)}
            />
          </StyledActions>
        </>
      ) : null}
      {definition.aiPolicy === undefined ? null : (
        <>
          <StyledCardTitle>Use of AI tools</StyledCardTitle>
          <StyledHint>
            {definition.aiPolicy.reminder}{' '}
            <StyledLink
              href={definition.aiPolicy.url}
              target="_blank"
              rel="noreferrer"
            >
              Read the journal’s policy
            </StyledLink>
          </StyledHint>
          {AI_CHOICES.map(({ value, label }) => (
            <StyledOption key={value}>
              <input
                type="radio"
                name="ai-use"
                checked={answers.aiUse === value}
                onChange={() => void saveAnswers({ [AI_USE_KEY]: value })}
              />
              {label}
            </StyledOption>
          ))}
          {answers.aiUse === 'DECLARED' ? (
            <>
              <StyledField>
                Your declaration, in your own words: which tool, what for, and
                how much. It belongs in {definition.aiPolicy.where}.
                <StyledTextarea
                  aria-label="AI declaration"
                  value={declaration}
                  onChange={(event) => setDeclaration(event.target.value)}
                  onBlur={() => void saveDeclaration()}
                />
              </StyledField>
              <StyledActions>
                <Button
                  title="Add it to the acknowledgements"
                  variant="secondary"
                  size="medium"
                  disabled={
                    declaration.trim().length === 0 ||
                    printedSections.some((section) =>
                      printedSectionText(section).includes(
                        printedSectionText(
                          { content: declaration },
                          textContext,
                        ).trim(),
                      ),
                    )
                  }
                  onClick={() => void addToAcknowledgements()}
                />
              </StyledActions>
            </>
          ) : null}
        </>
      )}
    </StyledCard>
  );
};
