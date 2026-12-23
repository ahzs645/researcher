import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isDefined } from 'twenty-shared/utils';

import {
  belongsTo,
  FIGURE_GQL,
  type FigureRecord,
  JOURNAL_GQL,
  type JournalRecord,
  MANUSCRIPT_GQL,
  type ManuscriptRecord,
  REFERENCE_GQL,
  type ReferenceRecord,
  SECTION_GQL,
  SECTION_SUMMARY_GQL,
  type SectionRecord,
  sortSections,
  SUBMISSION_TRACKING_EXTRAS_KEY,
  withSubmissionTracking,
} from '@/local-db/research/components/composer/manuscriptComposerData';
import { type ManuscriptSubmissionTracking } from '@/local-db/research/components/composer/ManuscriptSubmissionTrackingPanel';
import { type ManuscriptSubmissionDetails } from '@/local-db/research/components/ManuscriptSubmissionDetailsPanel';
import { type ManuscriptTitlePageDetails } from '@/local-db/research/components/composer/ManuscriptTitlePageTab';
import { useDrawnCharts } from '@/local-db/research/hooks/useDrawnCharts';
import { usePaperDatasets } from '@/local-db/research/linked-data/hooks/usePaperDatasets';
import {
  buildManuscriptBundle,
  countWords,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { isResearchHistoryAvailable } from '@/local-db/research/history/researchHistoryWorkspace';
import { rewriteCitationKeys } from '@/local-db/research/manuscript/manuscriptCitationKeyRewrite';
import {
  parseManuscriptExportStyleOverrides,
  serializeManuscriptExportStyleOverrides,
  type ManuscriptExportStyleOverrides,
} from '@/local-db/research/manuscript/manuscriptExportStyleOverrides';
import { type FigureStyle } from '@/local-db/research/manuscript/manuscriptFigureStyle';
import { type ReferenceRecordUpdate } from '@/local-db/research/manuscript/manuscriptReferenceForm';
import { type PortableManuscriptSource } from '@/local-db/research/manuscript/manuscriptPortableManifest';
import { buildPortableManuscriptMetadata } from '@/local-db/research/manuscript/manuscriptPortableMetadata';
import {
  parseManuscriptTitlePageExtraLines,
  serializeManuscriptTitlePageExtraLines,
} from '@/local-db/research/manuscript/manuscriptTitlePage';
import {
  buildSectionSkeleton,
  missingScaffoldSections,
  type ScaffoldSectionDraft,
} from '@/local-db/research/manuscript/manuscriptScaffold';
import {
  type JournalStyle,
  type ReferenceLike,
  type SectionLike,
  type SectionPlacement,
} from '@/local-db/research/manuscript/manuscriptTypes';
import { countPrintedWords } from '@/local-db/research/paper-text/countPrintedWords';
import { createPaperTextContext } from '@/local-db/research/paper-text/resolvePaperText';
import {
  buildSubmissionRequirementValuesUpdate,
  CANONICAL_REQUIREMENT_FIELDS,
  preserveCorrespondingAuthorContact,
  serializeJournalSubmissionRequirements,
  parseManuscriptSubmissionExtras,
  serializeManuscriptSubmissionExtras,
  type JournalSubmissionRequirement,
  type SubmissionRequirementValues,
} from '@/local-db/research/manuscript/manuscriptSubmissionRequirements';
import {
  copyPaperComments,
  saveTextWithComments,
} from '@/local-db/research/word-review/wordReviewWorkspace';
import { getRecordsFromRecordConnection } from '@/object-record/cache/utils/getRecordsFromRecordConnection';
import { useCreateOneRecord } from '@/object-record/hooks/useCreateOneRecord';
import { useDeleteOneRecord } from '@/object-record/hooks/useDeleteOneRecord';
import { useFindManyRecords } from '@/object-record/hooks/useFindManyRecords';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';

export const useManuscriptComposer = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [manuscriptId, setManuscriptId] = useState<string | null>(() =>
    searchParams.get('manuscript'),
  );
  const [sectionId, setSectionId] = useState<string | null>(() =>
    searchParams.get('section'),
  );
  const { records: manuscriptRecords, refetch: refetchManuscripts } =
    useFindManyRecords({
      objectNameSingular: 'manuscript',
      recordGqlFields: MANUSCRIPT_GQL,
    });
  const { records: journalRecords, refetch: refetchJournals } =
    useFindManyRecords({
      objectNameSingular: 'journalTemplate',
      recordGqlFields: JOURNAL_GQL,
    });
  const { records: sectionRecords, refetch: refetchSections } =
    useFindManyRecords({
      objectNameSingular: 'manuscriptSection',
      recordGqlFields: isDefined(manuscriptId)
        ? SECTION_GQL
        : SECTION_SUMMARY_GQL,
      filter: isDefined(manuscriptId)
        ? { manuscriptId: { eq: manuscriptId } }
        : undefined,
    });
  const { records: figureRecords, refetch: refetchFigures } =
    useFindManyRecords({
      objectNameSingular: 'figure',
      recordGqlFields: FIGURE_GQL,
      filter: isDefined(manuscriptId)
        ? { manuscriptId: { eq: manuscriptId } }
        : undefined,
      skip: !isDefined(manuscriptId),
    });
  const { records: referenceRecords, refetch: refetchReferences } =
    useFindManyRecords({
      objectNameSingular: 'reference',
      recordGqlFields: REFERENCE_GQL,
      filter: isDefined(manuscriptId)
        ? { manuscriptId: { eq: manuscriptId } }
        : undefined,
      skip: !isDefined(manuscriptId),
    });
  const { createOneRecord: createSection } = useCreateOneRecord({
    objectNameSingular: 'manuscriptSection',
  });
  const { createOneRecord: createFigure } = useCreateOneRecord({
    objectNameSingular: 'figure',
  });
  const { createOneRecord: createManuscript } = useCreateOneRecord({
    objectNameSingular: 'manuscript',
  });
  const { createOneRecord: createReference } = useCreateOneRecord({
    objectNameSingular: 'reference',
  });
  const { deleteOneRecord: deleteSectionRecord } = useDeleteOneRecord({
    objectNameSingular: 'manuscriptSection',
  });
  const { deleteOneRecord: deleteReferenceRecord } = useDeleteOneRecord({
    objectNameSingular: 'reference',
  });
  const { updateOneRecord } = useUpdateOneRecord();
  const manuscripts = useMemo(
    () =>
      (manuscriptRecords as unknown as ManuscriptRecord[]).map(
        withSubmissionTracking,
      ),
    [manuscriptRecords],
  );
  const journals = journalRecords as unknown as JournalRecord[];
  const [journalId, setJournalId] = useState<string | null>(null);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [enqueueSubmissionSave] = useState(() => {
    let pendingSave = Promise.resolve();
    return (operation: () => Promise<void>) => {
      const queuedSave = pendingSave.then(operation, operation);
      pendingSave = queuedSave.catch(() => undefined);
      return queuedSave;
    };
  });
  // No implicit fallback to the first record: with several papers open, landing
  // on an arbitrary one is worse than showing the list and letting the user pick.
  const manuscript = isDefined(manuscriptId)
    ? manuscripts.find((item) => item.id === manuscriptId)
    : undefined;

  // A section deep-link still resolves its owning manuscript automatically.
  useEffect(() => {
    if (
      isDefined(manuscriptId) ||
      manuscripts.length === 0 ||
      !isDefined(sectionId)
    )
      return;
    const owningManuscriptId = (
      sectionRecords as unknown as SectionRecord[]
    ).find((section) => section.id === sectionId)?.manuscript?.id;
    if (isDefined(owningManuscriptId)) setManuscriptId(owningManuscriptId);
  }, [manuscripts, manuscriptId, sectionId, sectionRecords]);

  const updateSelectionParams = (
    nextManuscriptId: string,
    nextSectionId: string | null,
  ) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set('manuscript', nextManuscriptId);
        if (isDefined(nextSectionId)) next.set('section', nextSectionId);
        else next.delete('section');
        return next;
      },
      { replace: true },
    );
  };

  const selectManuscript = (nextManuscriptId: string) => {
    setManuscriptId(nextManuscriptId);
    setSectionId(null);
    setJournalId(
      manuscripts.find((item) => item.id === nextManuscriptId)?.targetJournal
        ?.id ??
        journals[0]?.id ??
        null,
    );
    updateSelectionParams(nextManuscriptId, null);
  };

  const selectSection = (nextSectionId: string) => {
    setSectionId(nextSectionId);
    if (isDefined(manuscript)) {
      updateSelectionParams(manuscript.id, nextSectionId);
    }
  };

  const storedSections = useMemo(
    () =>
      sortSections(
        (sectionRecords as unknown as SectionRecord[]).filter((section) =>
          isDefined(manuscript) ? belongsTo(section, manuscript.id) : false,
        ),
      ),
    [sectionRecords, manuscript],
  );
  const storedFigures = useMemo(
    () =>
      (figureRecords as unknown as FigureRecord[])
        .filter((figure) =>
          isDefined(manuscript) ? belongsTo(figure, manuscript.id) : false,
        )
        .map((figure) => ({
          ...figure,
          sectionId: figure.section?.id ?? null,
          datasetId: figure.dataset?.id ?? null,
        })),
    [figureRecords, manuscript],
  );
  const figures = useDrawnCharts(storedFigures);
  const datasets = usePaperDatasets(manuscript, storedFigures);
  const paperText = useMemo(
    () =>
      createPaperTextContext({
        manuscript: manuscript ?? {},
        figures: storedFigures,
        datasets: datasets.used,
      }),
    [manuscript, storedFigures, datasets.used],
  );
  // The words that print, not the marks around them.
  const sections = useMemo(
    () =>
      storedSections.map((section) =>
        /\{\{|\[\[option:/.test(section.content ?? '')
          ? {
              ...section,
              wordCount: countPrintedWords(section.content ?? '', paperText),
            }
          : section,
      ),
    [storedSections, paperText],
  );
  const references = useMemo(
    () =>
      (referenceRecords as unknown as ReferenceRecord[]).filter((reference) =>
        isDefined(manuscript) ? belongsTo(reference, manuscript.id) : false,
      ),
    [referenceRecords, manuscript],
  );

  useEffect(() => {
    // Journals can arrive before the papers. Choosing then would settle on the
    // first journal, whatever journal the paper names.
    if (!isDefined(journalId) && isDefined(manuscript)) {
      setJournalId(manuscript.targetJournal?.id ?? journals[0]?.id ?? null);
    }
  }, [manuscript, journals, journalId]);

  useEffect(() => {
    if (sections.length > 0 && !sections.some(({ id }) => id === sectionId)) {
      setSectionId(sections[0].id);
    }
  }, [sections, sectionId]);

  const style: JournalStyle = useMemo(
    () => journals.find((journal) => journal.id === journalId) ?? {},
    [journals, journalId],
  );
  const styleOverrides = useMemo(
    () => parseManuscriptExportStyleOverrides(manuscript?.exportStyleOverrides),
    [manuscript?.exportStyleOverrides],
  );
  const effectiveStyle = useMemo<JournalStyle>(
    () => ({ ...style, ...styleOverrides }),
    [style, styleOverrides],
  );
  const selectedSection = sections.find(({ id }) => id === sectionId);

  const bundle = useMemo(() => {
    if (!isDefined(manuscript)) return undefined;
    return buildManuscriptBundle({
      manuscript: {
        id: manuscript.id,
        name: manuscript.name,
        targetVenue: manuscript.targetVenue,
        authorLine: manuscript.authorLine,
        affiliations: manuscript.affiliations,
        titlePageExtraLines: parseManuscriptTitlePageExtraLines(
          manuscript.titlePageExtraLines,
        ),
        correspondingAuthor: manuscript.correspondingAuthor,
        supplementTitle: manuscript.supplementTitle,
        supplementAuthorLine: manuscript.supplementAuthorLine,
        supplementAffiliations: manuscript.supplementAffiliations,
        namedValues: manuscript.namedValues,
        optionalGroups: manuscript.optionalGroups,
      },
      sections,
      figures,
      references,
      datasets: datasets.used,
      style: effectiveStyle,
    });
  }, [
    manuscript,
    sections,
    figures,
    references,
    datasets.used,
    effectiveStyle,
  ]);

  const portableSource = useMemo<PortableManuscriptSource | undefined>(() => {
    if (!isDefined(manuscript)) return undefined;
    return {
      manuscript: buildPortableManuscriptMetadata(manuscript),
      sections,
      figures,
      references,
    };
  }, [manuscript, sections, figures, references]);

  const saveWithComments = (
    changedSectionId: string,
    save: () => Promise<void>,
  ) =>
    isResearchHistoryAvailable() && isDefined(manuscript)
      ? saveTextWithComments(manuscript.id, changedSectionId, save)
      : save();

  const persistSectionById = async (
    sectionIdToPersist: string,
    markdown: string,
  ) =>
    saveWithComments(sectionIdToPersist, async () => {
      await updateOneRecord({
        objectNameSingular: 'manuscriptSection',
        idToUpdate: sectionIdToPersist,
        updateOneRecordInput: {
          content: markdown,
          wordCount: countPrintedWords(markdown, paperText),
        },
      });
    });

  const persistSection = (markdown: string) => {
    if (!isDefined(selectedSection)) return;
    return persistSectionById(selectedSection.id, markdown);
  };

  const persistCitationLinkedSections = async (
    changedSections: SectionLike[],
  ) => {
    await Promise.all(
      changedSections.map((section) =>
        saveWithComments(section.id, async () => {
          await updateOneRecord({
            objectNameSingular: 'manuscriptSection',
            idToUpdate: section.id,
            updateOneRecordInput: {
              content: section.content ?? '',
              wordCount: countPrintedWords(section.content ?? '', paperText),
            },
          });
        }),
      ),
    );
    await refetchSections();
  };

  const addSection = async (draft?: ScaffoldSectionDraft) => {
    if (!isDefined(manuscript)) return;
    const created = await createSection({
      name: draft?.name ?? 'New section',
      manuscriptId: manuscript.id,
      sectionType: draft?.sectionType ?? 'OTHER',
      placement: draft?.placement ?? 'MAIN',
      orderIndex: sections.length,
      level: 1,
      status: 'NOT_STARTED',
      includeInExport: true,
      content: '',
      ...(isDefined(draft?.wordLimit) ? { wordLimit: draft.wordLimit } : {}),
    });
    await refetchSections();
    const createdId = (created as { id?: string } | undefined)?.id;
    if (isDefined(createdId)) selectSection(createdId);
  };

  const createBlankManuscript = async () => {
    const created = await createManuscript({
      name: 'Untitled manuscript',
      manuscriptType: 'JOURNAL_PAPER',
      status: 'DRAFTING',
    });
    await refetchManuscripts();
    const createdId = (created as { id?: string } | undefined)?.id;
    if (isDefined(createdId)) selectManuscript(createdId);
  };

  // Skeleton entries the manuscript still lacks — drives both the "add
  // missing sections" action and the typed add-section picker.
  const missingScaffold = useMemo(
    () =>
      missingScaffoldSections(
        buildSectionSkeleton(manuscript?.manuscriptType, effectiveStyle),
        sections,
      ),
    [manuscript?.manuscriptType, sections, effectiveStyle],
  );

  const scaffoldSections = async () => {
    if (!isDefined(manuscript)) return;
    let firstId: string | undefined;
    for (const draft of missingScaffold) {
      const created = await createSection({
        name: draft.name,
        manuscriptId: manuscript.id,
        sectionType: draft.sectionType,
        placement: draft.placement,
        orderIndex: sections.length + draft.orderIndex,
        level: 1,
        status: 'NOT_STARTED',
        includeInExport: draft.includeInExport,
        content: '',
        ...(isDefined(draft.wordLimit) ? { wordLimit: draft.wordLimit } : {}),
      });
      const createdId = (created as { id?: string } | undefined)?.id;
      if (!isDefined(firstId) && isDefined(createdId)) firstId = createdId;
    }
    await refetchSections();
    if (isDefined(firstId)) selectSection(firstId);
  };

  const saveSubmissionDetails = async (values: ManuscriptSubmissionDetails) => {
    if (!isDefined(manuscript)) return;
    await updateOneRecord({
      objectNameSingular: 'manuscript',
      idToUpdate: manuscript.id,
      updateOneRecordInput: values,
    });
    await refetchManuscripts();
  };

  const saveSubmissionTracking = async (
    values: ManuscriptSubmissionTracking,
  ) => {
    if (!isDefined(manuscript)) return;
    const extras = parseManuscriptSubmissionExtras(manuscript.submissionExtras);
    extras[SUBMISSION_TRACKING_EXTRAS_KEY] = {
      journalConfirmed: String(values.journalConfirmed),
      submittedAt: values.submittedAt,
      version: values.version,
    };
    await updateOneRecord({
      objectNameSingular: 'manuscript',
      idToUpdate: manuscript.id,
      updateOneRecordInput: {
        status: values.status,
        submissionExtras: serializeManuscriptSubmissionExtras(extras),
      },
    });
    await refetchManuscripts();
  };

  const saveTitlePageDetails = async (values: ManuscriptTitlePageDetails) => {
    if (!isDefined(manuscript)) return;
    const {
      keywords,
      keywordsSectionId,
      titlePageExtraLines,
      ...manuscriptValues
    } = values;
    await Promise.all([
      updateOneRecord({
        objectNameSingular: 'manuscript',
        idToUpdate: manuscript.id,
        updateOneRecordInput: {
          ...manuscriptValues,
          titlePageExtraLines:
            serializeManuscriptTitlePageExtraLines(titlePageExtraLines),
        },
      }),
      ...(isDefined(keywordsSectionId)
        ? [
            updateOneRecord({
              objectNameSingular: 'manuscriptSection',
              idToUpdate: keywordsSectionId,
              updateOneRecordInput: {
                content: keywords,
                wordCount: countWords(keywords),
              },
            }),
          ]
        : []),
    ]);
    await Promise.all([refetchManuscripts(), refetchSections()]);
  };

  const addKeywordsSection = async () => {
    if (!isDefined(manuscript)) return;
    const frontMatterOrder = Math.max(
      -1,
      ...sections
        .filter((section) => section.placement === 'FRONT_MATTER')
        .map((section) => section.orderIndex ?? -1),
    );
    await createSection({
      name: 'Keywords',
      manuscriptId: manuscript.id,
      sectionType: 'KEYWORDS',
      placement: 'FRONT_MATTER',
      orderIndex: frontMatterOrder + 1,
      level: 1,
      status: 'NOT_STARTED',
      includeInExport: true,
      content: '',
      wordCount: 0,
    });
    await refetchSections();
  };

  const duplicateCurrentManuscript = async (): Promise<string> => {
    if (!isDefined(manuscript)) {
      throw new Error('A manuscript is required before duplicating');
    }
    if (isDuplicating) {
      throw new Error('This manuscript is already being duplicated');
    }

    setIsDuplicating(true);
    try {
      const duplicate = (await createManuscript({
        name: `${manuscript.name ?? 'Untitled manuscript'} (copy)`,
        status: manuscript.status ?? 'DRAFTING',
        ...(isDefined(manuscript.manuscriptType)
          ? { manuscriptType: manuscript.manuscriptType }
          : {}),
        ...(isDefined(manuscript.targetVenue)
          ? { targetVenue: manuscript.targetVenue }
          : {}),
        ...(isDefined(manuscript.doi) ? { doi: manuscript.doi } : {}),
        ...(isDefined(manuscript.authorLine)
          ? { authorLine: manuscript.authorLine }
          : {}),
        ...(isDefined(manuscript.affiliations)
          ? { affiliations: manuscript.affiliations }
          : {}),
        ...(isDefined(manuscript.titlePageExtraLines)
          ? { titlePageExtraLines: manuscript.titlePageExtraLines }
          : {}),
        ...(isDefined(manuscript.correspondingAuthor)
          ? { correspondingAuthor: manuscript.correspondingAuthor }
          : {}),
        ...(isDefined(manuscript.supplementTitle)
          ? { supplementTitle: manuscript.supplementTitle }
          : {}),
        ...(isDefined(manuscript.supplementAuthorLine)
          ? { supplementAuthorLine: manuscript.supplementAuthorLine }
          : {}),
        ...(isDefined(manuscript.supplementAffiliations)
          ? { supplementAffiliations: manuscript.supplementAffiliations }
          : {}),
        ...(isDefined(manuscript.exportStyleOverrides)
          ? { exportStyleOverrides: manuscript.exportStyleOverrides }
          : {}),
        ...(isDefined(manuscript.submissionExtras)
          ? { submissionExtras: manuscript.submissionExtras }
          : {}),
        ...(isDefined(manuscript.coverLetter)
          ? { coverLetter: manuscript.coverLetter }
          : {}),
        ...(isDefined(manuscript.highlights)
          ? { highlights: manuscript.highlights }
          : {}),
        ...(isDefined(manuscript.competingInterests)
          ? { competingInterests: manuscript.competingInterests }
          : {}),
        ...(isDefined(manuscript.suggestedReviewers)
          ? { suggestedReviewers: manuscript.suggestedReviewers }
          : {}),
        ...(isDefined(manuscript.namedValues)
          ? { namedValues: manuscript.namedValues }
          : {}),
        ...(isDefined(manuscript.optionalGroups)
          ? { optionalGroups: manuscript.optionalGroups }
          : {}),
        ...(isDefined(manuscript.contributorDetails)
          ? { contributorDetails: manuscript.contributorDetails }
          : {}),
        ...(isDefined(manuscript.researchAssets)
          ? { researchAssets: manuscript.researchAssets }
          : {}),
        ...(isDefined(manuscript.targetJournal?.id)
          ? { targetJournalId: manuscript.targetJournal.id }
          : {}),
      })) as { id?: string } | undefined;
      const duplicateId = duplicate?.id;
      if (!isDefined(duplicateId)) {
        throw new Error('Could not create a manuscript copy');
      }

      const duplicateSectionIds = new Map<string, string>();
      for (const section of sections) {
        const created = (await createSection({
          name: section.name ?? 'Untitled section',
          manuscriptId: duplicateId,
          sectionType: section.sectionType ?? 'OTHER',
          placement: section.placement ?? 'MAIN',
          content: section.content ?? '',
          orderIndex: section.orderIndex ?? 0,
          level: section.level ?? 1,
          wordCount: section.wordCount ?? countWords(section.content ?? ''),
          status: section.status ?? 'NOT_STARTED',
          includeInExport: section.includeInExport ?? true,
          // The text points at sections by this key.
          ...(isDefined(section.refKey) ? { refKey: section.refKey } : {}),
          ...(isDefined(section.wordLimit)
            ? { wordLimit: section.wordLimit }
            : {}),
          ...(isDefined(section.optionalGroup)
            ? { optionalGroup: section.optionalGroup }
            : {}),
        })) as { id?: string } | undefined;
        if (isDefined(created?.id)) {
          duplicateSectionIds.set(section.id, created.id);
        }
      }

      const duplicateFigureIds = new Map<string, string>();
      for (const figure of figures) {
        const created = (await createFigure({
          name: figure.name ?? 'Untitled figure',
          manuscriptId: duplicateId,
          refKey: figure.refKey ?? `asset-${Date.now()}`,
          sourceLabel: figure.sourceLabel,
          caption: figure.caption,
          assetKind: figure.assetKind ?? 'FIGURE',
          placement: figure.placement ?? 'MAIN',
          imageSource: figure.imageSource ?? 'NONE',
          imageUrl: figure.imageUrl,
          altText: figure.altText,
          credit: figure.credit,
          widthPercent: figure.widthPercent,
          orderIndex: figure.orderIndex ?? 0,
          tableData: figure.tableData,
          equationLatex: figure.equationLatex,
          diagramSource: figure.diagramSource,
          ...(isDefined(figure.dataLinks)
            ? { dataLinks: figure.dataLinks }
            : {}),
          ...(isDefined(figure.optionalGroup)
            ? { optionalGroup: figure.optionalGroup }
            : {}),
          ...(isDefined(figure.datasetId)
            ? { datasetId: figure.datasetId }
            : {}),
          ...(isDefined(figure.sectionId) &&
          duplicateSectionIds.has(figure.sectionId)
            ? { sectionId: duplicateSectionIds.get(figure.sectionId) }
            : {}),
        })) as { id?: string } | undefined;
        if (isDefined(created?.id)) {
          duplicateFigureIds.set(figure.id, created.id);
        }
      }

      for (const reference of references) {
        await createReference({
          name: reference.name,
          manuscriptId: duplicateId,
          citationKey: reference.citationKey,
          cslType: reference.cslType,
          authors: reference.authors,
          year: reference.year,
          containerTitle: reference.containerTitle,
          volume: reference.volume,
          issue: reference.issue,
          pages: reference.pages,
          doi: reference.doi,
          url: reference.url,
          cslJson: reference.cslJson,
          ...(isDefined(reference.optionalGroup)
            ? { optionalGroup: reference.optionalGroup }
            : {}),
          notes: reference.notes,
        });
      }

      // Comments exist only where the workspace is kept in this browser.
      if (isResearchHistoryAvailable()) {
        await copyPaperComments(
          manuscript.id,
          duplicateId,
          new Map([...duplicateSectionIds, ...duplicateFigureIds]),
        );
      }

      await Promise.all([
        refetchManuscripts(),
        refetchSections(),
        refetchFigures(),
        refetchReferences(),
      ]);
      setManuscriptId(duplicateId);
      setSectionId(null);
      setJournalId(manuscript.targetJournal?.id ?? journals[0]?.id ?? null);
      updateSelectionParams(duplicateId, null);
      return duplicateId;
    } finally {
      setIsDuplicating(false);
    }
  };

  const deleteSection = async (sectionIdToDelete: string) => {
    await deleteSectionRecord(sectionIdToDelete);
    await refetchSections();
    if (sectionId === sectionIdToDelete && isDefined(manuscript)) {
      setSectionId(null);
      updateSelectionParams(manuscript.id, null);
    }
  };

  const duplicateSection = async (sectionIdToDuplicate: string) => {
    if (!isDefined(manuscript)) return;
    const section = sections.find(({ id }) => id === sectionIdToDuplicate);
    if (!isDefined(section)) return;
    const created = await createSection({
      name: `${section.name ?? 'Untitled section'} (copy)`,
      manuscriptId: manuscript.id,
      sectionType: section.sectionType ?? 'OTHER',
      placement: section.placement ?? 'MAIN',
      orderIndex:
        Math.max(
          -1,
          ...sections
            .filter((candidate) => candidate.placement === section.placement)
            .map((candidate) => candidate.orderIndex ?? -1),
        ) + 1,
      level: section.level ?? 1,
      status: 'DRAFTING',
      includeInExport: section.includeInExport !== false,
      content: section.content ?? '',
      wordCount: countWords(section.content ?? ''),
      ...(isDefined(section.wordLimit) ? { wordLimit: section.wordLimit } : {}),
      ...(isDefined(section.optionalGroup)
        ? { optionalGroup: section.optionalGroup }
        : {}),
    });
    await refetchSections();
    const createdId = (created as { id?: string } | undefined)?.id;
    if (isDefined(createdId)) selectSection(createdId);
  };

  const deleteSections = async (sectionIdsToDelete: string[]) => {
    await Promise.all(sectionIdsToDelete.map(deleteSectionRecord));
    await refetchSections();
    if (isDefined(sectionId) && sectionIdsToDelete.includes(sectionId)) {
      setSectionId(null);
      if (isDefined(manuscript)) updateSelectionParams(manuscript.id, null);
    }
  };

  const refetchReferencesAndVerifyDeleted = async (
    referenceIdsToDelete: string[],
  ) => {
    const result = await refetchReferences();
    if (!isDefined(result.data?.references)) {
      throw new Error('Could not verify deleted references');
    }
    const deletedReferenceIds = new Set(referenceIdsToDelete);
    const survivingReferenceIds = getRecordsFromRecordConnection({
      recordConnection: result.data.references,
    })
      .map(({ id }) => id)
      .filter((id) => deletedReferenceIds.has(id));
    if (survivingReferenceIds.length > 0) {
      throw new Error(
        `Reference deletion did not persist for: ${survivingReferenceIds.join(', ')}`,
      );
    }
  };

  const deleteReferences = async (referenceIdsToDelete: string[]) => {
    await Promise.all(
      referenceIdsToDelete.map((referenceId) =>
        deleteReferenceRecord(referenceId),
      ),
    );
    await refetchReferencesAndVerifyDeleted(referenceIdsToDelete);
  };

  const mergeDuplicateReferences = async (
    keptReference: ReferenceLike,
    removedReferences: ReferenceLike[],
  ) => {
    const keptKey = keptReference.citationKey?.trim() || keptReference.id;
    const replacements = new Map(
      removedReferences.map((reference) => [
        reference.citationKey?.trim() || reference.id,
        keptKey,
      ]),
    );
    const changedSections = sections.flatMap((section) => {
      const content = rewriteCitationKeys(section.content ?? '', replacements);
      return content === (section.content ?? '') ? [] : [{ section, content }];
    });
    const changedFigures = figures.flatMap((figure) => {
      const caption = rewriteCitationKeys(figure.caption ?? '', replacements);
      const tableData = rewriteCitationKeys(
        figure.tableData ?? '',
        replacements,
      );
      if (
        caption === (figure.caption ?? '') &&
        tableData === (figure.tableData ?? '')
      ) {
        return [];
      }
      return [{ figure, caption, tableData }];
    });

    await Promise.all([
      ...changedSections.map(({ section, content }) =>
        updateOneRecord({
          objectNameSingular: 'manuscriptSection',
          idToUpdate: section.id,
          updateOneRecordInput: {
            content,
            wordCount: countWords(content),
          },
        }),
      ),
      ...changedFigures.map(({ figure, caption, tableData }) =>
        updateOneRecord({
          objectNameSingular: 'figure',
          idToUpdate: figure.id,
          updateOneRecordInput: { caption, tableData },
        }),
      ),
    ]);
    await deleteReferences(removedReferences.map(({ id }) => id));
    await Promise.all([refetchSections(), refetchFigures()]);
  };

  const updateReference = async (
    reference: ReferenceLike,
    referenceUpdate: ReferenceRecordUpdate,
  ) => {
    const previousKey = reference.citationKey?.trim() || reference.id;
    const nextKey = referenceUpdate.citationKey?.trim() || previousKey;
    const replacements = new Map([[previousKey, nextKey]]);
    const changedSections =
      previousKey === nextKey
        ? []
        : sections.flatMap((section) => {
            const content = rewriteCitationKeys(
              section.content ?? '',
              replacements,
            );
            return content === (section.content ?? '')
              ? []
              : [{ section, content }];
          });
    const changedFigures =
      previousKey === nextKey
        ? []
        : figures.flatMap((figure) => {
            const caption = rewriteCitationKeys(
              figure.caption ?? '',
              replacements,
            );
            const tableData = rewriteCitationKeys(
              figure.tableData ?? '',
              replacements,
            );
            return caption === (figure.caption ?? '') &&
              tableData === (figure.tableData ?? '')
              ? []
              : [{ figure, caption, tableData }];
          });

    await Promise.all([
      updateOneRecord({
        objectNameSingular: 'reference',
        idToUpdate: reference.id,
        updateOneRecordInput: referenceUpdate,
      }),
      ...changedSections.map(({ section, content }) =>
        updateOneRecord({
          objectNameSingular: 'manuscriptSection',
          idToUpdate: section.id,
          updateOneRecordInput: { content, wordCount: countWords(content) },
        }),
      ),
      ...changedFigures.map(({ figure, caption, tableData }) =>
        updateOneRecord({
          objectNameSingular: 'figure',
          idToUpdate: figure.id,
          updateOneRecordInput: { caption, tableData },
        }),
      ),
    ]);
    await Promise.all([
      refetchReferences(),
      ...(changedSections.length > 0 ? [refetchSections()] : []),
      ...(changedFigures.length > 0 ? [refetchFigures()] : []),
    ]);
  };

  const linkedJournal = journals.find(
    (journal) => journal.id === manuscript?.targetJournal?.id,
  );

  const requireSubmissionTarget = (
    targetJournal: JournalRecord | undefined,
  ): JournalRecord => {
    const resolvedTarget = targetJournal ?? linkedJournal;
    if (!isDefined(resolvedTarget)) {
      throw new Error('A target journal is required before saving');
    }
    return resolvedTarget;
  };

  const setTargetJournal = async (targetJournal: JournalRecord) => {
    if (!isDefined(manuscript)) {
      throw new Error('A manuscript is required before selecting a journal');
    }
    // Optimistic select, rolled back on failure — otherwise the Export tab
    // formats for a journal the Submission checklist never adopted.
    const previousJournalId = journalId;
    setJournalId(targetJournal.id);
    if (manuscript.targetJournal?.id === targetJournal.id) return;

    try {
      await updateOneRecord({
        objectNameSingular: 'manuscript',
        idToUpdate: manuscript.id,
        updateOneRecordInput: {
          targetJournalId: targetJournal.id,
          ...(isDefined(targetJournal.name)
            ? { targetVenue: targetJournal.name }
            : {}),
        },
      });
    } catch (error) {
      setJournalId(previousJournalId);
      throw error;
    }
  };

  const refetchCurrentManuscript = async (): Promise<ManuscriptRecord> => {
    if (!isDefined(manuscript)) {
      throw new Error('A manuscript is required before saving');
    }
    const result = await refetchManuscripts();
    if (!isDefined(result.data)) {
      throw new Error('Could not refresh the manuscript before saving');
    }
    const refreshedManuscripts = getRecordsFromRecordConnection({
      recordConnection: result.data.manuscripts,
    }) as unknown as ManuscriptRecord[];
    const refreshedManuscript = refreshedManuscripts.find(
      ({ id }) => id === manuscript.id,
    );
    if (!isDefined(refreshedManuscript)) {
      throw new Error('Could not refresh the manuscript before saving');
    }
    return refreshedManuscript;
  };

  const saveSubmissionRequirementValues = (
    values: SubmissionRequirementValues,
    targetJournal?: JournalRecord,
  ) =>
    enqueueSubmissionSave(async () => {
      if (!isDefined(manuscript)) {
        throw new Error('A manuscript is required before saving');
      }
      const resolvedTarget = requireSubmissionTarget(targetJournal);
      await setTargetJournal(resolvedTarget);
      const hasExtras = Object.keys(values).some(
        (key) => CANONICAL_REQUIREMENT_FIELDS[key] === undefined,
      );
      const latestManuscript = hasExtras
        ? await refetchCurrentManuscript()
        : manuscript;
      const update = buildSubmissionRequirementValuesUpdate({
        changedValues: values,
        template: resolvedTarget,
        latestSubmissionExtras: latestManuscript.submissionExtras,
      });
      if (Object.keys(update).length === 0) return;
      await updateOneRecord({
        objectNameSingular: 'manuscript',
        idToUpdate: manuscript.id,
        updateOneRecordInput: update,
      });
      await refetchManuscripts();
    });

  const saveJournalSubmissionRequirements = (
    requirements: JournalSubmissionRequirement[],
    targetJournal?: JournalRecord,
  ) =>
    enqueueSubmissionSave(async () => {
      const resolvedTarget = requireSubmissionTarget(targetJournal);
      await setTargetJournal(resolvedTarget);
      await updateOneRecord({
        objectNameSingular: 'journalTemplate',
        idToUpdate: resolvedTarget.id,
        updateOneRecordInput: {
          submissionRequirements:
            serializeJournalSubmissionRequirements(requirements),
        },
      });
      await Promise.all([refetchJournals(), refetchManuscripts()]);
    });

  const keepJournalSubmissionValue = (
    key: string,
    value: string,
    targetJournal?: JournalRecord,
  ) =>
    enqueueSubmissionSave(async () => {
      if (!isDefined(manuscript)) {
        throw new Error('A manuscript is required before saving');
      }
      const resolvedTarget = requireSubmissionTarget(targetJournal);
      await setTargetJournal(resolvedTarget);
      if (key === 'KEYWORDS') {
        const keywordsSection = sections.find(
          (section) => section.sectionType?.toLocaleUpperCase() === 'KEYWORDS',
        );
        if (!isDefined(keywordsSection)) {
          throw new Error('The manuscript has no keywords section');
        }
        await updateOneRecord({
          objectNameSingular: 'manuscriptSection',
          idToUpdate: keywordsSection.id,
          updateOneRecordInput: {
            content: value,
            wordCount: countWords(value),
          },
        });
        await Promise.all([refetchSections(), refetchManuscripts()]);
        return;
      }
      const field =
        key === 'AUTHOR_ORDER'
          ? 'authorLine'
          : key === 'CORRESPONDING_AUTHOR'
            ? 'correspondingAuthor'
            : undefined;
      if (field === undefined) {
        throw new Error(`Cannot apply journal value for ${key}`);
      }
      const latestManuscript =
        field === 'correspondingAuthor'
          ? await refetchCurrentManuscript()
          : manuscript;
      const nextValue =
        field === 'correspondingAuthor'
          ? preserveCorrespondingAuthorContact(
              latestManuscript.correspondingAuthor ?? '',
              value,
            )
          : value;
      await updateOneRecord({
        objectNameSingular: 'manuscript',
        idToUpdate: manuscript.id,
        updateOneRecordInput: { [field]: nextValue },
      });
      await refetchManuscripts();
    });

  const selectJournal = async (nextJournalId: string) => {
    const selectedJournal = journals.find(
      (journal) => journal.id === nextJournalId,
    );
    if (!isDefined(selectedJournal)) {
      throw new Error('Could not find the selected journal');
    }
    await setTargetJournal(selectedJournal);
    await refetchManuscripts();
  };

  const changeSectionPlacement = async (
    sectionIdToMove: string,
    placement: SectionPlacement,
  ) => {
    const section = sections.find(({ id }) => id === sectionIdToMove);
    if (!isDefined(section) || section.placement === placement) return;
    const nextOrder =
      Math.max(
        -1,
        ...sections
          .filter((candidate) => candidate.placement === placement)
          .map((candidate) => candidate.orderIndex ?? -1),
      ) + 1;
    const assetPlacement = placement === 'SUPPLEMENT' ? 'SUPPLEMENT' : 'MAIN';

    await Promise.all([
      updateOneRecord({
        objectNameSingular: 'manuscriptSection',
        idToUpdate: section.id,
        updateOneRecordInput: { placement, orderIndex: nextOrder },
      }),
      ...figures
        .filter((figure) => figure.sectionId === section.id)
        .map((figure) =>
          updateOneRecord({
            objectNameSingular: 'figure',
            idToUpdate: figure.id,
            updateOneRecordInput: { placement: assetPlacement },
          }),
        ),
    ]);
    await Promise.all([refetchSections(), refetchFigures()]);
  };

  const reorderSection = async (sourceId: string, targetId: string) => {
    const source = sections.find(({ id }) => id === sourceId);
    const target = sections.find(({ id }) => id === targetId);
    if (
      !isDefined(source) ||
      !isDefined(target) ||
      source.id === target.id ||
      source.placement !== target.placement
    ) {
      return;
    }
    await Promise.all([
      updateOneRecord({
        objectNameSingular: 'manuscriptSection',
        idToUpdate: source.id,
        updateOneRecordInput: { orderIndex: target.orderIndex ?? 0 },
      }),
      updateOneRecord({
        objectNameSingular: 'manuscriptSection',
        idToUpdate: target.id,
        updateOneRecordInput: { orderIndex: source.orderIndex ?? 0 },
      }),
    ]);
    await refetchSections();
  };

  const changeSectionIncludeInExport = async (
    sectionIdToUpdate: string,
    includeInExport: boolean,
  ) => {
    if (!sections.some((section) => section.id === sectionIdToUpdate)) return;
    await updateOneRecord({
      objectNameSingular: 'manuscriptSection',
      idToUpdate: sectionIdToUpdate,
      updateOneRecordInput: { includeInExport },
    });
    await refetchSections();
  };

  const saveStyleOverrides = async (
    overrides: ManuscriptExportStyleOverrides,
  ) => {
    if (!isDefined(manuscript)) return;
    await updateOneRecord({
      objectNameSingular: 'manuscript',
      idToUpdate: manuscript.id,
      updateOneRecordInput: {
        exportStyleOverrides:
          serializeManuscriptExportStyleOverrides(overrides),
      },
    });
    await refetchManuscripts();
  };

  // The look shared by the paper's charts lives with its export overrides, so it
  // travels with them. Null goes back to each chart's own settings.
  const saveFigureStyle = (figureStyle: FigureStyle | null) => {
    const { figureStyle: _previous, ...overrides } = styleOverrides;
    return saveStyleOverrides(
      figureStyle === null
        ? overrides
        : { ...overrides, figureStyle: JSON.stringify(figureStyle) },
    );
  };

  const refetchImportedRecords = () =>
    Promise.all([
      refetchManuscripts(),
      refetchSections(),
      refetchFigures(),
      refetchReferences(),
    ]);

  // After a restore every record of the paper may be another version, its
  // target journal included.
  const reloadRestoredManuscript = async () => {
    await Promise.all([refetchImportedRecords(), refetchJournals()]);
    // Chosen again from what the paper now names, by the effect above.
    setJournalId(null);
  };

  return {
    manuscripts,
    journals,
    manuscript,
    sections,
    figures,
    references,
    datasets,
    selectedSection,
    journalId,
    isDuplicating,
    style,
    styleOverrides,
    effectiveStyle,
    bundle,
    portableSource,
    selectManuscript,
    // Every section across all manuscripts, for the composer's landing list.
    allSections: sectionRecords as unknown as SectionRecord[],
    selectSection,
    persistSection,
    persistSectionById,
    persistCitationLinkedSections,
    addSection,
    createBlankManuscript,
    scaffoldSections,
    missingScaffold,
    saveSubmissionDetails,
    saveSubmissionTracking,
    saveTitlePageDetails,
    addKeywordsSection,
    duplicateCurrentManuscript,
    duplicateSection,
    deleteSection,
    deleteSections,
    deleteReferences,
    mergeDuplicateReferences,
    updateReference,
    saveSubmissionRequirementValues,
    saveJournalSubmissionRequirements,
    keepJournalSubmissionValue,
    selectJournal,
    changeSectionPlacement,
    reorderSection,
    changeSectionIncludeInExport,
    saveStyleOverrides,
    saveFigureStyle,
    refetchImportedRecords,
    reloadRestoredManuscript,
    refetchSectionsAndFigures: () =>
      Promise.all([refetchSections(), refetchFigures()]),
    refetchPackageRecords: () =>
      Promise.all([refetchManuscripts(), refetchSections()]),
    refetchFigures,
    refetchReferences,
  };
};
