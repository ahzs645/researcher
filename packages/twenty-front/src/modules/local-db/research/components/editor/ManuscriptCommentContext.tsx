import { createContext, useContext } from 'react';

import { type EditorSelection } from '@/local-db/research/components/editor/readEditorSelection';

type StartComment = (selection: EditorSelection | undefined) => void;

// Given by a view that shows comments beside the editor. Without it the
// editor offers none.
const ManuscriptCommentContext = createContext<StartComment | undefined>(
  undefined,
);

export const ManuscriptCommentProvider = ManuscriptCommentContext.Provider;

export const useStartComment = (): StartComment | undefined =>
  useContext(ManuscriptCommentContext);
