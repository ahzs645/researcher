import { createExtension } from '@blocknote/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

import { unprintedRanges } from '@/local-db/research/optional-passages/components/optionalPassageRanges';

export const UNPRINTED_CLASS = 'manuscript-unprinted';

const optionalPassageKey = new PluginKey<{
  isGroupOn: (group: string) => boolean;
  decorations: DecorationSet;
}>('manuscriptOptionalPassages');

const decorate = (
  document: Parameters<typeof unprintedRanges>[0],
  isGroupOn: (group: string) => boolean,
): DecorationSet => {
  const attributes = {
    class: UNPRINTED_CLASS,
    title: 'Not printed as the optional parts are switched now',
  };
  const decorations = unprintedRanges(document, isGroupOn).flatMap(
    ({ from, to }) => {
      if (from >= to) return [];
      const found: Decoration[] = [];
      document.nodesBetween(from, to, (node, position) => {
        if (node.isInline) {
          found.push(
            Decoration.inline(
              Math.max(from, position),
              Math.min(to, position + node.nodeSize),
              attributes,
            ),
          );
          return false;
        }
        // An equation or a figure on a line of its own holds no text to dim.
        if (node.isAtom && position >= from && position + node.nodeSize <= to) {
          found.push(
            Decoration.node(position, position + node.nodeSize, attributes),
          );
          return false;
        }
        return true;
      });
      return found;
    },
  );
  return DecorationSet.create(document, decorations);
};

// Dims what is left out in print. The groups live outside the document, so the
// editor is told each time they change.
export const createOptionalPassageExtension = () =>
  createExtension({
    key: 'manuscriptOptionalPassages',
    prosemirrorPlugins: [
      new Plugin({
        key: optionalPassageKey,
        state: {
          init: () => ({
            isGroupOn: () => true,
            decorations: DecorationSet.empty,
          }),
          apply: (transaction, current) => {
            const isGroupOn: typeof current.isGroupOn =
              transaction.getMeta(optionalPassageKey) ?? current.isGroupOn;
            return isGroupOn === current.isGroupOn && !transaction.docChanged
              ? current
              : {
                  isGroupOn,
                  decorations: decorate(transaction.doc, isGroupOn),
                };
          },
        },
        props: {
          decorations: (state) =>
            optionalPassageKey.getState(state)?.decorations,
        },
      }),
    ],
  });

export const showGroupsInEditor = (
  view: EditorView,
  isGroupOn: (group: string) => boolean,
): void =>
  view.dispatch(
    view.state.tr
      .setMeta(optionalPassageKey, isGroupOn)
      .setMeta('addToHistory', false),
  );
