/* oxlint-disable twenty/no-hardcoded-colors -- ink on paper, the same in every theme. */
import { Text, View } from '@react-pdf/renderer';
import { createElement, type ReactNode } from 'react';

import { LINE_NUMBERS_SKIP } from './manuscriptPdfLineNumbers';
import { type RevisionKind } from './manuscriptRevisionMarks';

// Underlined or struck through as well as coloured, so a change is still a
// change on a black and white printout.
export const PDF_REVISION_STYLES = {
  ADDED: { color: '#0b3fd1', textDecoration: 'underline' },
  REMOVED: { color: '#b3261e', textDecoration: 'line-through' },
} as const;

const FRAMES = {
  ADDED: { label: 'NEW', borderStyle: 'solid' },
  REMOVED: { label: 'REMOVED', borderStyle: 'dashed' },
} as const;

const FRAME_BORDER = 1;
const FRAME_PADDING = 4;
// How much narrower than its frame a picture has to be.
export const PDF_REVISION_FRAME_POINTS = 2 * (FRAME_BORDER + FRAME_PADDING);

// A picture or an equation cannot be underlined. It gets a frame that says
// what happened to it.
export const framePdfRevision = (
  drawing: ReactNode,
  kind: RevisionKind | undefined,
): ReactNode =>
  kind === undefined
    ? drawing
    : createElement(
        View,
        {
          key: `revision-${kind}`,
          wrap: false,
          style: {
            borderColor: PDF_REVISION_STYLES[kind].color,
            borderStyle: FRAMES[kind].borderStyle,
            borderWidth: FRAME_BORDER,
            marginVertical: 3,
            padding: FRAME_PADDING,
          },
        },
        createElement(
          View,
          LINE_NUMBERS_SKIP as never,
          createElement(
            Text,
            {
              style: {
                color: PDF_REVISION_STYLES[kind].color,
                fontSize: 7,
                fontWeight: 700,
                lineHeight: 1.2,
              },
            },
            FRAMES[kind].label,
          ),
        ),
        drawing,
      );
