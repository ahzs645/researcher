import { useEffect, useRef, useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { type HeldBase } from '@/local-db/data-source/recordBases';
import { subscribeToWorkspaceChanges } from '@/local-db/data-source/workspaceChanges';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { type ManuscriptEditor } from '@/local-db/research/components/editor/ManuscriptEditorSchema';
import { scanCitationTokens } from '@/local-db/research/manuscript/manuscriptCitationTokens';
import {
  manuscriptBlocksToMarkdown,
  markdownToManuscriptBlocks,
} from '@/local-db/research/manuscript/manuscriptEditorContent';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

const SAVE_DELAY_IN_MS = 800;
// Someone who types without a pause loses at most this much.
const LONGEST_SAVE_DELAY_IN_MS = 3000;

type SectionAutosaveOptions = {
  // The keys of the paper's references, which tell a bare `@key` from a handle.
  citationKeys: string[];
  editor: ManuscriptEditor;
  initialMarkdown: string;
  onPersist: (markdown: string) => void | Promise<void>;
  onPersistError?: () => void;
  sectionId?: string;
};

const readStoredText = async (sectionId: string): Promise<string | null> => {
  const section = await getBridgeDataSource()
    .db.table('manuscriptSection')
    .get(sectionId);
  return section === undefined || section.deletedAt
    ? null
    : String(section.content ?? '');
};

const bareCitationsIn = (markdown: string, citationKeys: string[]): string =>
  scanCitationTokens(markdown, new Set(citationKeys))
    .filter(({ items }) => items[0].isNarrative === true)
    .map(({ raw }) => raw)
    .join(' ');

// Stores a section while it is typed, and keeps the editor in step with
// changes made to the same section elsewhere.
export const useSectionAutosave = ({
  citationKeys,
  editor,
  initialMarkdown,
  onPersist,
  onPersistError,
  sectionId,
}: SectionAutosaveOptions) => {
  const { clearUnsaved, isUnsaved, markUnsaved, trackSave } =
    useManuscriptSaveStatus();
  const { enqueueInfoSnackBar } = useSnackBar();
  const [mountedOnPersist] = useState(() => onPersist);
  const [ownSource] = useState(
    () => `section:${sectionId ?? crypto.randomUUID()}`,
  );
  // The editor's own bookkeeping: nothing on screen depends on it.
  // oxlint-disable-next-line twenty/no-state-useref
  const session = useRef({
    // Loading text also reports a change, which is not the person's.
    isLoading: true,
    // What the editor writes for text nobody has touched since it was loaded
    // or saved. The first round trip through the editor can reformat it.
    settledMarkdown: '',
    // What the database holds as far as this editor knows.
    storedText: initialMarkdown,
    bareCitations: '',
    savingCount: 0,
    saves: Promise.resolve(),
    isMounted: true,
    base: null as HeldBase | null,
  });

  const readEditor = () => manuscriptBlocksToMarkdown(editor, editor.document);

  const load = (markdown: string) => {
    session.current.isLoading = true;
    // BlockNote's markdown ⇄ blocks methods are synchronous in this version.
    const blocks = markdownToManuscriptBlocks(
      editor,
      markdown,
      new Set(citationKeys),
    );
    if (blocks.length > 0 || editor.document.length > 0) {
      editor.replaceBlocks(editor.document, blocks);
    }
    session.current.settledMarkdown = readEditor();
    session.current.storedText = markdown;
    session.current.bareCitations = bareCitationsIn(markdown, citationKeys);
    session.current.base?.rebase({ content: markdown });
    session.current.isLoading = false;
  };

  const save = () => {
    const markdown = readEditor();
    if (markdown === session.current.settledMarkdown) {
      clearUnsaved(ownSource);
      return;
    }
    const persistMarkdown = async () => {
      await mountedOnPersist(markdown);
      session.current.settledMarkdown = markdown;
      const storedText =
        sectionId === undefined ? markdown : await readStoredText(sectionId);
      session.current.storedText = storedText ?? markdown;
    };
    const run = async () => {
      try {
        await trackSave(persistMarkdown, ownSource);
        // Someone chose the other tab's version. Text typed since then stays:
        // saving it asks again.
        if (
          session.current.isMounted &&
          session.current.storedText !== markdown &&
          readEditor() === markdown
        ) {
          load(session.current.storedText);
        }
      } catch {
        onPersistError?.();
      } finally {
        session.current.savingCount -= 1;
      }
    };
    // One after the other, so an older text never lands on a newer one. The
    // first starts at once: there may be no later when the page is closing.
    session.current.saves =
      session.current.savingCount === 0
        ? run()
        : session.current.saves.then(run);
    session.current.savingCount += 1;
  };

  const saveSoon = useDebouncedCallback(save, SAVE_DELAY_IN_MS, {
    maxWait: LONGEST_SAVE_DELAY_IN_MS,
  });

  // Text that failed to save has nothing waiting any more, but must not be
  // left behind either.
  const saveNow = () => {
    saveSoon.cancel();
    if (isUnsaved(ownSource)) save();
    return session.current.saves;
  };

  const catchUp = async () => {
    if (sectionId === undefined || session.current.savingCount > 0) return;
    const storedText = await readStoredText(sectionId);
    if (
      storedText === null ||
      storedText === session.current.storedText ||
      !session.current.isMounted ||
      session.current.savingCount > 0
    ) {
      return;
    }
    // Saving now puts both versions side by side.
    if (isUnsaved(ownSource)) {
      await saveNow();
      return;
    }
    load(storedText);
    enqueueInfoSnackBar({
      message: 'This section now shows a change made in another tab.',
      options: { dedupeKey: `section-changed-${sectionId}` },
    });
  };

  // The page and database events below outlive the render that set them up.
  // oxlint-disable-next-line twenty/no-state-useref
  const latest = useRef({ saveNow, catchUp });
  useEffect(() => {
    latest.current = { saveNow, catchUp };
  });

  useEffect(() => {
    const { current } = session;
    current.isMounted = true;
    load(initialMarkdown);
    if (sectionId === undefined) {
      return () => {
        current.isMounted = false;
        void latest.current.saveNow();
      };
    }
    const dataSource = getBridgeDataSource();
    const base = dataSource.holdBase('manuscriptSection', sectionId, {
      content: initialMarkdown,
    });
    current.base = base;
    // What the list showed can already be out of date.
    void latest.current.catchUp();
    const unsubscribe = subscribeToWorkspaceChanges(
      dataSource.db.name,
      ({ objectName, recordIds }) => {
        if (
          objectName === 'manuscriptSection' &&
          recordIds.includes(sectionId)
        ) {
          void latest.current.catchUp();
        }
      },
    );
    return () => {
      current.isMounted = false;
      unsubscribe();
      void latest.current.saveNow().finally(base.release);
    };
    // Mount-once: the parent remounts via `key` when the section changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // References can arrive after the text, or be added while it is open.
  const citationKeySignature = citationKeys.join('|');
  useEffect(() => {
    const { isLoading, savingCount, storedText, bareCitations } =
      session.current;
    if (isLoading || savingCount > 0 || isUnsaved(ownSource)) return;
    if (bareCitationsIn(storedText, citationKeys) !== bareCitations) {
      load(storedText);
    }
    // The signature stands for the keys, which are a new list each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [citationKeySignature]);

  return {
    handleChange: () => {
      if (session.current.isLoading) return;
      markUnsaved(ownSource, () => latest.current.saveNow());
      saveSoon();
    },
  };
};
