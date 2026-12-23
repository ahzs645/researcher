import { useState } from 'react';
import { v4 } from 'uuid';
import { Button } from 'twenty-ui/input';

import { useManuscriptDraft } from '@/local-db/research/components/composer/hooks/useManuscriptDraft';
import { type ManuscriptRecord } from '@/local-db/research/components/composer/manuscriptComposerData';
import { type ReferenceLike } from '@/local-db/research/manuscript/manuscriptTypes';

import { type useSubmissionRecords } from '@/local-db/research/submission/hooks/useSubmissionRecords';
import {
  parseResearchAssets,
  referenceKeyOfAsset,
  RESEARCH_ASSET_KINDS,
  type ResearchAsset,
  type ResearchAssetKind,
  serializeResearchAssets,
} from '@/local-db/research/submission/researchAssets';
import {
  StyledActions,
  StyledCard,
  StyledCardTitle,
  StyledField,
  StyledFields,
  StyledHint,
  StyledInput,
  StyledRow,
  StyledRowCopy,
  StyledRows,
  StyledSelect,
} from './submissionCardStyles';

type ResearchAssetsCardProps = {
  manuscript: ManuscriptRecord;
  references: ReferenceLike[];
  records: ReturnType<typeof useSubmissionRecords>;
};

const SOURCE = 'research-assets';

export const ResearchAssetsCard = ({
  manuscript,
  references,
  records,
}: ResearchAssetsCardProps) => {
  const [assets, setAssets] = useState(() =>
    parseResearchAssets(manuscript.researchAssets),
  );
  // What this form last read or stored. Compared with the record itself, a
  // change from another tab would make the old text here look unsaved.
  const [savedValue, setSavedValue] = useState(() =>
    serializeResearchAssets(assets),
  );
  const value = serializeResearchAssets(assets);
  const save = async (next = assets) => {
    const researchAssets = serializeResearchAssets(next);
    if (researchAssets === savedValue) return true;
    const isSaved = await records.saveFields({ researchAssets }, SOURCE);
    if (isSaved) setSavedValue(researchAssets);
    return isSaved;
  };
  useManuscriptDraft({
    source: SOURCE,
    value,
    isDirty: value !== savedValue,
    save: () => save(),
  });

  const withChange = (id: string, change: Partial<ResearchAsset>) =>
    assets.map((asset) => (asset.id === id ? { ...asset, ...change } : asset));
  const saveNow = (next: ResearchAsset[]) => {
    setAssets(next);
    void save(next);
  };

  return (
    <StyledCard>
      <StyledCardTitle>Data and code</StyledCardTitle>
      <StyledHint>
        What the paper rests on and where it can be found. The checks look for a
        DOI and for a citation in the text.
      </StyledHint>
      <StyledRows>
        {assets.map((asset, index) => {
          const name = asset.title || `Item ${index + 1}`;
          const textField = (
            field: 'title' | 'doi' | 'url' | 'accessNote',
            label: string,
            placeholder?: string,
          ) => (
            <StyledField>
              {label}
              <StyledInput
                aria-label={`${name}: ${label}`}
                placeholder={placeholder}
                value={asset[field] ?? ''}
                onChange={(event) =>
                  setAssets(
                    withChange(asset.id, { [field]: event.target.value }),
                  )
                }
                onBlur={() => void save()}
              />
            </StyledField>
          );
          return (
            <StyledRow key={asset.id}>
              <StyledRowCopy>
                <StyledFields>
                  <StyledField>
                    Kind
                    <StyledSelect
                      aria-label={`${name}: kind`}
                      value={asset.kind}
                      onChange={(event) =>
                        saveNow(
                          withChange(asset.id, {
                            kind: event.target.value as ResearchAssetKind,
                          }),
                        )
                      }
                    >
                      {RESEARCH_ASSET_KINDS.map((kind) => (
                        <option key={kind.value} value={kind.value}>
                          {kind.label}
                        </option>
                      ))}
                    </StyledSelect>
                  </StyledField>
                  {textField('title', 'Title')}
                  {textField('doi', 'DOI', '10.5281/zenodo.0000000')}
                  {textField('url', 'Link, if there is no DOI')}
                  {textField(
                    'accessNote',
                    'How to get it, or why it is not public',
                  )}
                  <StyledField>
                    Reference that cites it
                    <StyledSelect
                      aria-label={`${name}: reference`}
                      value={referenceKeyOfAsset(asset, references) ?? ''}
                      onChange={(event) =>
                        saveNow(
                          withChange(asset.id, {
                            referenceKey: event.target.value,
                          }),
                        )
                      }
                    >
                      <option value="">None yet</option>
                      {references.map((reference) => (
                        <option
                          key={reference.id}
                          value={reference.citationKey?.trim() || reference.id}
                        >
                          {reference.name ?? reference.citationKey}
                        </option>
                      ))}
                    </StyledSelect>
                  </StyledField>
                </StyledFields>
              </StyledRowCopy>
              <Button
                title="Remove"
                ariaLabel={`Remove ${name}`}
                variant="tertiary"
                size="small"
                onClick={() =>
                  saveNow(assets.filter(({ id }) => id !== asset.id))
                }
              />
            </StyledRow>
          );
        })}
      </StyledRows>
      <StyledActions>
        <Button
          title="Add data or code"
          variant="secondary"
          size="medium"
          onClick={() =>
            setAssets([...assets, { id: v4(), kind: 'DATA', title: '' }])
          }
        />
      </StyledActions>
    </StyledCard>
  );
};
