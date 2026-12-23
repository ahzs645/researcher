import { type Dispatch, type SetStateAction } from 'react';
import { IconArrowDown, IconArrowUp } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';

import { ResearchButton } from '@/local-db/research/components/interface/ResearchButton';
import {
  type ManuscriptContributorValues,
  ManuscriptContributorsEditor,
} from '@/local-db/research/components/composer/ManuscriptContributorsEditor';
import {
  StyledTitlePageCard,
  StyledTitlePageExtraLineRow,
  StyledTitlePageField,
  StyledTitlePageFields,
  StyledTitlePageHeading,
  StyledTitlePageHint,
  StyledTitlePageInput,
  StyledTitlePageRowActions,
  StyledTitlePageTextarea,
} from '@/local-db/research/components/composer/manuscriptTitlePageStyles';
import { moveManuscriptTitlePageLine } from '@/local-db/research/manuscript/manuscriptTitlePage';
import { PrintedTextPreview } from '@/local-db/research/linked-data/components/PrintedTextPreview';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

type ManuscriptTitlePageFieldsProps = {
  contributors: ManuscriptContributorValues;
  extraLines: string[];
  hasKeywordsSection: boolean;
  isSaving: boolean;
  keywords: string;
  name: string;
  onAddKeywordsSection: () => Promise<void>;
  onChangeContributors: (values: ManuscriptContributorValues) => void;
  onChangeExtraLines: Dispatch<SetStateAction<string[]>>;
  onChangeKeywords: (value: string) => void;
  onChangeName: (value: string) => void;
  onSave: () => void;
};

export const ManuscriptTitlePageFields = ({
  contributors,
  extraLines,
  hasKeywordsSection,
  isSaving,
  keywords,
  name,
  onAddKeywordsSection,
  onChangeContributors,
  onChangeExtraLines,
  onChangeKeywords,
  onChangeName,
  onSave,
}: ManuscriptTitlePageFieldsProps) => {
  const { enqueueErrorSnackBar } = useSnackBar();

  return (
    <StyledTitlePageFields>
      <StyledTitlePageCard>
        <StyledTitlePageField>
          Manuscript title
          <StyledTitlePageInput
            aria-label="Manuscript title"
            value={name}
            onChange={(event) => onChangeName(event.target.value)}
          />
          <PrintedTextPreview text={name} place="The title" />
          <StyledTitlePageHint>
            This is the manuscript record&apos;s name — it appears in the
            manuscript list, exports, and the submission checklist.
          </StyledTitlePageHint>
        </StyledTitlePageField>
      </StyledTitlePageCard>
      <StyledTitlePageCard>
        <ManuscriptContributorsEditor
          initialValues={contributors}
          onChange={onChangeContributors}
        />
      </StyledTitlePageCard>
      <StyledTitlePageCard>
        <StyledTitlePageHeading>
          Keywords
          {!hasKeywordsSection ? (
            <ResearchButton
              title="Add keywords section"
              onClick={() =>
                void onAddKeywordsSection().catch(() =>
                  enqueueErrorSnackBar({
                    message: 'Could not add keywords section',
                  }),
                )
              }
            />
          ) : null}
        </StyledTitlePageHeading>
        {!hasKeywordsSection ? (
          <StyledTitlePageHint>
            Add a real keywords section to edit and export keywords here.
          </StyledTitlePageHint>
        ) : (
          <>
            <StyledTitlePageTextarea
              aria-label="Keywords"
              value={keywords}
              onChange={(event) => onChangeKeywords(event.target.value)}
            />
            <StyledTitlePageHint>
              Edits the manuscript&apos;s real Keywords section.
            </StyledTitlePageHint>
          </>
        )}
      </StyledTitlePageCard>
      <StyledTitlePageCard>
        <StyledTitlePageHeading>
          Extra title-page lines
          <ResearchButton
            title="Add line"
            onClick={() => onChangeExtraLines((current) => [...current, ''])}
          />
        </StyledTitlePageHeading>
        <StyledTitlePageHint>
          Thesis, degree, institution, and date lines appear after affiliations.
          A line of <code>---</code> is vertical space, for spreading a cover
          page out.
        </StyledTitlePageHint>
        {extraLines.map((line, index) => (
          <StyledTitlePageExtraLineRow key={index}>
            <StyledTitlePageInput
              aria-label={`Extra title-page line ${index + 1}`}
              value={line}
              onChange={(event) =>
                onChangeExtraLines((current) =>
                  current.map((entry, entryIndex) =>
                    entryIndex === index ? event.target.value : entry,
                  ),
                )
              }
            />
            <StyledTitlePageRowActions>
              <ResearchButton
                title="Move up"
                Icon={IconArrowUp}
                isIconOnly
                level="text"
                aria-label={`Move extra line ${index + 1} up`}
                disabled={index === 0}
                onClick={() =>
                  onChangeExtraLines((current) =>
                    moveManuscriptTitlePageLine(current, index, -1),
                  )
                }
              />
              <ResearchButton
                title="Move down"
                Icon={IconArrowDown}
                isIconOnly
                level="text"
                aria-label={`Move extra line ${index + 1} down`}
                disabled={index === extraLines.length - 1}
                onClick={() =>
                  onChangeExtraLines((current) =>
                    moveManuscriptTitlePageLine(current, index, 1),
                  )
                }
              />
              <ResearchButton
                title="Remove"
                level="text"
                aria-label={`Remove extra line ${index + 1}`}
                onClick={() =>
                  onChangeExtraLines((current) =>
                    current.filter(
                      (_entry, entryIndex) => entryIndex !== index,
                    ),
                  )
                }
              />
            </StyledTitlePageRowActions>
          </StyledTitlePageExtraLineRow>
        ))}
      </StyledTitlePageCard>
      <Button
        title={isSaving ? 'Saving…' : 'Save front matter'}
        variant="primary"
        accent="blue"
        size="medium"
        disabled={isSaving}
        onClick={onSave}
      />
    </StyledTitlePageFields>
  );
};
