import { filterSuggestionItems } from '@blocknote/core/extensions';
import {
  getDefaultReactSlashMenuItems,
  type DefaultReactSuggestionItem,
} from '@blocknote/react';
import {
  IconAt,
  IconFunction,
  IconLink,
  IconMessage,
  IconNumbers,
  IconSitemap,
  IconEyeOff,
} from 'twenty-ui/display';

import { type ManuscriptEditor } from '@/local-db/research/components/editor/ManuscriptEditorSchema';
import { manuscriptReferenceKey } from '@/local-db/research/components/editor/ManuscriptEditorContext';
import { type ReferenceLike } from '@/local-db/research/manuscript/manuscriptTypes';

export const getManuscriptSlashMenuItems = (
  editor: ManuscriptEditor,
  openCitationPicker: () => void,
  openCrossReferencePicker: () => void,
  openAssetPicker: () => void,
  openNumberPicker: () => void,
  openOptionalPassagePicker: () => void,
  query: string,
): DefaultReactSuggestionItem[] => {
  const items: DefaultReactSuggestionItem[] = [
    ...getDefaultReactSlashMenuItems(editor),
    {
      title: 'Inline equation',
      aliases: ['math', 'latex', 'formula'],
      group: 'Manuscript',
      icon: <IconFunction />,
      onItemClick: () =>
        editor.insertInlineContent([
          { type: 'inlineEquation', props: { latex: 'x' } },
          ' ',
        ]),
    },
    {
      title: 'Display equation',
      aliases: ['math', 'latex', 'formula', 'block equation'],
      group: 'Manuscript',
      icon: <IconFunction />,
      onItemClick: () => {
        const block = editor.getTextCursorPosition().block;
        editor.updateBlock(block, {
          type: 'displayEquation',
          props: { latex: 'x' },
        });
      },
    },
    {
      title: 'Citation',
      aliases: ['reference', 'cite', 'source'],
      group: 'Manuscript',
      icon: <IconAt />,
      onItemClick: openCitationPicker,
    },
    {
      title: 'Cross-reference',
      aliases: [
        'figure reference',
        'table reference',
        'equation reference',
        'section reference',
      ],
      group: 'Manuscript',
      icon: <IconLink />,
      onItemClick: openCrossReferencePicker,
    },
    {
      title: 'Number from your data',
      aliases: ['value', 'statistic', 'mean', 'slope', 'data', 'result'],
      subtext: 'Follows the dataset or chart it comes from',
      group: 'Manuscript',
      icon: <IconNumbers />,
      onItemClick: openNumberPicker,
    },
    {
      title: 'Optional passage',
      aliases: ['option', 'switch', 'conditional', 'set aside'],
      subtext: 'Printed only while its group is on',
      group: 'Manuscript',
      icon: <IconEyeOff />,
      onItemClick: openOptionalPassagePicker,
    },
    {
      title: 'Diagram',
      aliases: ['mermaid', 'flowchart', 'sequence', 'graph'],
      group: 'Manuscript',
      icon: <IconSitemap />,
      onItemClick: () => {
        // Serializes back to a ```mermaid fence; a diagram that needs a number
        // and a caption is a figure instead, created from the Figures tab.
        const block = editor.getTextCursorPosition().block;
        editor.updateBlock(block, {
          type: 'mermaidDiagram',
          props: { source: 'flowchart TD\n  A[Start] --> B[Next]' },
        });
      },
    },
    {
      title: 'Note',
      aliases: ['comment', 'todo', 'reminder'],
      subtext: 'Saved with the section, never printed',
      group: 'Manuscript',
      icon: <IconMessage />,
      onItemClick: () =>
        editor.insertInlineContent([
          { type: 'note', props: { text: ' To do ' } },
          ' ',
        ]),
    },
    {
      title: 'Insert asset',
      aliases: ['figure', 'table', 'equation', 'place asset'],
      group: 'Manuscript',
      icon: <IconLink />,
      onItemClick: openAssetPicker,
    },
  ];
  return filterSuggestionItems(items, query);
};

export const getManuscriptReferenceSuggestionItems = (
  editor: ManuscriptEditor,
  references: ReferenceLike[],
  query: string,
): DefaultReactSuggestionItem[] => {
  const normalized = query.trim().toLocaleLowerCase();
  return references
    .filter((reference) => {
      const searchable = [
        manuscriptReferenceKey(reference),
        reference.authors,
        reference.name,
      ]
        .filter((value): value is string => typeof value === 'string')
        .join(' ')
        .toLocaleLowerCase();
      return searchable.includes(normalized);
    })
    .map((reference) => {
      const citationKey = manuscriptReferenceKey(reference);
      return {
        title: reference.name ?? citationKey,
        subtext: [citationKey, reference.authors].filter(Boolean).join(' · '),
        icon: <IconLink />,
        onItemClick: () =>
          editor.insertInlineContent([
            { type: 'citation', props: { citationKey } },
            ' ',
          ]),
      };
    });
};
