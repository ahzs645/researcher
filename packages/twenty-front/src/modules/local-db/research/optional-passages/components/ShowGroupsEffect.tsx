import { useEffect } from 'react';

import { type ManuscriptEditor } from '@/local-db/research/components/editor/ManuscriptEditorSchema';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { showGroupsInEditor } from '@/local-db/research/optional-passages/components/optionalPassageExtension';

// Keeps the dimming of an open section in step with the groups.
export const ShowGroupsEffect = ({ editor }: { editor: ManuscriptEditor }) => {
  const { groups } = usePaperData();
  const signature = groups
    .filter(({ isOn }) => isOn)
    .map(({ key }) => key)
    .join('|');
  useEffect(() => {
    const on = new Set(signature.split('|'));
    showGroupsInEditor(editor.prosemirrorView, (group) => on.has(group));
  }, [editor, signature]);
  return null;
};
