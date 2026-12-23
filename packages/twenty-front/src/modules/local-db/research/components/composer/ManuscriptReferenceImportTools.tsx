import { styled } from '@linaria/react';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ManuscriptManualReferenceForm } from '@/local-db/research/components/composer/references/ManuscriptManualReferenceForm';
import {
  cslItemToReferenceDraft,
  doiCslJsonUrl,
  parseReferences,
  type ReferenceDraft,
} from '@/local-db/research/manuscript/manuscriptReferenceImport';
import { dedupeReferenceDrafts } from '@/local-db/research/manuscript/manuscriptReferenceStore';
import { type ReferenceLike } from '@/local-db/research/manuscript/manuscriptTypes';
import {
  fetchZoteroCollections,
  fetchZoteroReferences,
  isZoteroConfigComplete,
  ZoteroRequestError,
  type ZoteroCollection,
  type ZoteroConfig,
} from '@/local-db/research/manuscript/manuscriptZoteroImport';
import { useCreateOneRecord } from '@/object-record/hooks/useCreateOneRecord';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

type ManuscriptReferenceImportToolsProps = {
  manuscriptId: string;
  projectId?: string | null;
  references: ReferenceLike[];
  onChanged: () => void;
};

const StyledCard = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  padding: ${themeCssVariables.spacing[3]};
`;
const StyledTitle = styled.span`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.sm};
  font-weight: ${themeCssVariables.font.weight.medium};
`;
const StyledInput = styled.input`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  flex: 1;
  font-size: ${themeCssVariables.font.size.sm};
  min-width: 140px;
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
`;

const StyledTextarea = styled.textarea`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  font-family: monospace;
  font-size: ${themeCssVariables.font.size.xs};
  min-height: 72px;
  padding: ${themeCssVariables.spacing[2]};
  resize: vertical;
`;

const StyledActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledSelect = styled.select`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
`;

export const ManuscriptReferenceImportTools = ({
  manuscriptId,
  projectId,
  references,
  onChanged,
}: ManuscriptReferenceImportToolsProps) => {
  const { createOneRecord } = useCreateOneRecord({
    objectNameSingular: 'reference',
  });
  const { enqueueSuccessSnackBar, enqueueErrorSnackBar } = useSnackBar();
  const [pasteText, setPasteText] = useState('');
  const [doi, setDoi] = useState('');
  const [zotero, setZotero] = useState<ZoteroConfig>({
    apiKey: '',
    libraryType: 'users',
    libraryId: '',
  });
  const [zoteroCollections, setZoteroCollections] = useState<
    ZoteroCollection[] | null
  >(null);
  const [zoteroCollectionKey, setZoteroCollectionKey] = useState('');
  const [zoteroCount, setZoteroCount] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isManualOpen, setIsManualOpen] = useState(false);

  const createFromDrafts = async (drafts: ReferenceDraft[]) => {
    const { added, duplicateCount } = dedupeReferenceDrafts(references, drafts);
    for (const draft of added) {
      await createOneRecord({
        ...draft,
        manuscriptId,
        ...(projectId ? { projectId } : {}),
      });
    }
    onChanged();
    return { addedCount: added.length, duplicateCount };
  };

  const summarize = (
    addedCount: number,
    duplicateCount: number,
    source: string,
  ) => {
    if (addedCount === 0) {
      enqueueSuccessSnackBar({
        message:
          duplicateCount > 0
            ? `Already in your library — skipped ${duplicateCount} duplicate(s)`
            : 'Nothing to import',
      });
      return;
    }
    const skipped =
      duplicateCount > 0 ? `, skipped ${duplicateCount} duplicate(s)` : '';
    enqueueSuccessSnackBar({
      message: `Imported ${addedCount} reference(s)${source}${skipped}`,
    });
  };

  const importPaste = async () => {
    if (isBusy) return;
    const drafts = parseReferences(pasteText);
    if (drafts.length === 0) {
      enqueueErrorSnackBar({ message: 'Could not parse any references' });
      return;
    }
    setIsBusy(true);
    try {
      const result = await createFromDrafts(drafts);
      summarize(result.addedCount, result.duplicateCount, '');
      setPasteText('');
    } catch {
      enqueueErrorSnackBar({ message: 'Could not import these references' });
    } finally {
      setIsBusy(false);
    }
  };

  const importDoi = async () => {
    if (isBusy || doi.trim().length === 0) return;
    setIsBusy(true);
    try {
      const response = await fetch(doiCslJsonUrl(doi), {
        headers: { Accept: 'application/vnd.citationstyles.csl+json' },
      });
      if (!response.ok) {
        enqueueErrorSnackBar({
          message: `DOI lookup failed (${response.status})`,
        });
        return;
      }
      const item = (await response.json()) as Record<string, unknown>;
      const result = await createFromDrafts([cslItemToReferenceDraft(item)]);
      summarize(result.addedCount, result.duplicateCount, ' from DOI');
      setDoi('');
    } catch {
      enqueueErrorSnackBar({ message: 'Could not reach doi.org' });
    } finally {
      setIsBusy(false);
    }
  };

  const updateZotero = (update: Partial<ZoteroConfig>) => {
    setZotero((previous) => ({ ...previous, ...update }));
    // Another library has other collections.
    setZoteroCollections(null);
    setZoteroCollectionKey('');
  };

  const reportZoteroError = (error: unknown) =>
    enqueueErrorSnackBar({
      message:
        error instanceof ZoteroRequestError
          ? error.status === 403
            ? 'Zotero refused the key for this library. Nothing was imported.'
            : `Zotero request failed (${error.status}). Nothing was imported.`
          : 'Could not reach Zotero — check the key/library id. Nothing was imported.',
    });

  const loadZoteroCollections = async () => {
    if (isBusy || !isZoteroConfigComplete(zotero)) return;
    setIsBusy(true);
    try {
      setZoteroCollections(await fetchZoteroCollections(zotero));
    } catch (error) {
      reportZoteroError(error);
    } finally {
      setIsBusy(false);
    }
  };

  const importZotero = async () => {
    if (isBusy || !isZoteroConfigComplete(zotero)) return;
    setIsBusy(true);
    try {
      let drafts: ReferenceDraft[];
      try {
        drafts = await fetchZoteroReferences(zotero, {
          collectionKey: zoteroCollectionKey,
          onProgress: setZoteroCount,
        });
      } catch (error) {
        reportZoteroError(error);
        return;
      }
      if (drafts.length === 0) {
        enqueueErrorSnackBar({
          message:
            zoteroCollectionKey.length > 0
              ? 'No references in that Zotero collection'
              : 'No references in that Zotero library',
        });
        return;
      }
      const result = await createFromDrafts(drafts);
      summarize(result.addedCount, result.duplicateCount, ' from Zotero');
    } catch {
      enqueueErrorSnackBar({ message: 'Could not save the references' });
    } finally {
      setZoteroCount(null);
      setIsBusy(false);
    }
  };

  return (
    <StyledCard>
      <StyledTitle>Add references</StyledTitle>
      <Button
        title={
          isManualOpen ? 'Cancel manual reference' : 'Add reference manually'
        }
        variant="secondary"
        size="small"
        onClick={() => setIsManualOpen((isOpen) => !isOpen)}
      />
      {isManualOpen ? (
        <ManuscriptManualReferenceForm
          manuscriptId={manuscriptId}
          projectId={projectId}
          references={references}
          onChanged={onChanged}
          onCancel={() => setIsManualOpen(false)}
        />
      ) : null}
      <StyledTitle>Import references</StyledTitle>
      <StyledActions>
        <StyledInput
          placeholder="Add by DOI (e.g. 10.1038/…)"
          value={doi}
          onChange={(event) => setDoi(event.target.value)}
        />
        <Button
          title="Add"
          variant="secondary"
          size="small"
          disabled={isBusy || doi.trim().length === 0}
          onClick={importDoi}
        />
      </StyledActions>
      <StyledTextarea
        placeholder="Paste BibTeX or CSL-JSON…"
        value={pasteText}
        onChange={(event) => setPasteText(event.target.value)}
      />
      <Button
        title={isBusy ? 'Importing…' : 'Import pasted references'}
        variant="secondary"
        size="small"
        disabled={isBusy || pasteText.trim().length === 0}
        onClick={importPaste}
      />
      <StyledActions>
        <StyledSelect
          aria-label="Zotero library type"
          value={zotero.libraryType}
          onChange={(event) =>
            updateZotero({
              libraryType: event.target.value as ZoteroConfig['libraryType'],
            })
          }
        >
          <option value="users">Zotero user</option>
          <option value="groups">Zotero group</option>
        </StyledSelect>
        <StyledInput
          placeholder="Library ID"
          value={zotero.libraryId}
          onChange={(event) => updateZotero({ libraryId: event.target.value })}
        />
        <StyledInput
          type="password"
          placeholder="Zotero API key"
          value={zotero.apiKey}
          onChange={(event) => updateZotero({ apiKey: event.target.value })}
        />
        {zoteroCollections === null ? (
          <Button
            title="Choose a collection"
            variant="secondary"
            size="small"
            disabled={isBusy || !isZoteroConfigComplete(zotero)}
            onClick={loadZoteroCollections}
          />
        ) : (
          <StyledSelect
            aria-label="Zotero collection"
            value={zoteroCollectionKey}
            onChange={(event) => setZoteroCollectionKey(event.target.value)}
          >
            <option value="">Whole library</option>
            {zoteroCollections.map(({ key, name, itemCount }) => (
              <option key={key} value={key}>
                {name}
                {itemCount === undefined ? '' : ` (${itemCount})`}
              </option>
            ))}
          </StyledSelect>
        )}
        <Button
          title={
            zoteroCount === null
              ? 'Import from Zotero'
              : `Importing… ${zoteroCount} read`
          }
          variant="secondary"
          size="small"
          disabled={isBusy || !isZoteroConfigComplete(zotero)}
          onClick={importZotero}
        />
      </StyledActions>
    </StyledCard>
  );
};
