import { type NewBookmark } from 'document-kit/word-review';

import { hashText } from '@/local-db/research/history/researchHistoryHash';
import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import { prepareManuscriptBundleWithCsl } from '@/local-db/research/manuscript/manuscriptCslIntegration';

import { buildSentCopy, MARK_PREFIX } from './sentCopy';
import { type SentCopy, type SentParagraph } from './wordReviewTypes';

export const SENT_COPY_PROPERTY = 'ResearcherSentCopy';
export const SAVE_POINT_PROPERTY = 'ResearcherSavePoint';

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// Loaded when a file is sent or comes back, not with every page.
export const loadWordReview = () => import('document-kit/word-review');

// The same version sent twice is one sent copy, so its id is its content.
const nameSentCopy = async (copy: SentCopy): Promise<SentCopy> => {
  const id = (
    await hashText(
      JSON.stringify([
        copy.manuscriptId,
        copy.sources,
        copy.hidden,
        copy.paragraphs.map(({ mark: _mark, ...paragraph }) => paragraph),
      ]),
    )
  ).slice(0, 12);
  return {
    ...copy,
    id,
    paragraphs: copy.paragraphs.map((paragraph, index) => ({
      ...paragraph,
      mark: `${MARK_PREFIX}${id}_${index.toString(36)}`,
    })),
  };
};

const bookmarksOf = (
  { mark, text, source }: SentParagraph,
  paragraph: number,
): NewBookmark[] => [
  {
    name: mark,
    start: { paragraph, offset: 0 },
    end: { paragraph, offset: text.length },
  },
  // Each citation, reference to a figure, equation and number on its own, so
  // it is known again when a co-author moves the words around it.
  ...(source?.spans ?? []).flatMap((span, index): NewBookmark[] =>
    span.kind === 'TEXT' || span.kind === 'LABEL'
      ? []
      : [
          {
            name: `${mark}_${index.toString(36)}`,
            start: { paragraph, offset: span.printedStart },
            end: { paragraph, offset: span.printedEnd },
          },
        ],
  ),
];

// The finished Word file with invisible marks, and the record of what was
// sent. Nothing that prints changes: bookmarks take no room on the page.
export const markWordFile = async ({
  file,
  bundle,
  fileName,
  savePointId,
  now = () => new Date(),
  editBeforeSave,
}: {
  file: Blob;
  bundle: ManuscriptBundle;
  fileName: string;
  savePointId?: string;
  now?: () => Date;
  editBeforeSave?: (
    editor: ReturnType<
      Awaited<ReturnType<typeof loadWordReview>>['openWordEditor']
    >,
    sentCopy: SentCopy,
  ) => void;
}): Promise<{ file: Blob; sentCopy: SentCopy }> => {
  const { openWordEditor } = await loadWordReview();
  const editor = openWordEditor(new Uint8Array(await file.arrayBuffer()));
  const sentCopy = await nameSentCopy(
    buildSentCopy({
      bundle: await prepareManuscriptBundleWithCsl(bundle, {
        citationAnchors: true,
      }),
      paragraphs: editor.paragraphs(),
      id: '',
      ...(savePointId === undefined ? {} : { savePointId }),
      createdAt: now().toISOString(),
      fileName,
    }),
  );
  editor.addBookmarks(sentCopy.paragraphs.flatMap(bookmarksOf));
  editBeforeSave?.(editor, sentCopy);
  editor.setProperties({
    [SENT_COPY_PROPERTY]: sentCopy.id,
    ...(savePointId === undefined
      ? {}
      : { [SAVE_POINT_PROPERTY]: savePointId }),
  });
  return {
    file: new Blob([editor.save() as BlobPart], { type: DOCX_MIME }),
    sentCopy,
  };
};
