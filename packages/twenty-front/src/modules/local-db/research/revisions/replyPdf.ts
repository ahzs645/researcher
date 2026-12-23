/* oxlint-disable twenty/no-hardcoded-colors -- ink on paper, the same in every theme. */
import {
  Document,
  Page,
  pdf,
  type Styles,
  Text,
  View,
} from '@react-pdf/renderer';
import { createElement, type ReactNode } from 'react';

import { manuscriptPdfFontStack } from '@/local-db/research/manuscript/manuscriptPdfFonts';
import {
  A4_HEIGHT_POINTS,
  PAGE_MARGIN_POINTS,
} from '@/local-db/research/manuscript/manuscriptPageMetrics';

import {
  NO_CHANGE_TEXT,
  paragraphsIn,
  REPLY_LABELS,
  type ReplyDocument,
} from './replyDocument';

type PrintStyle = Styles[string];

const CHANGE_COLOR = '#0b3fd1';

const text = (
  content: string,
  style: PrintStyle = {},
  props: Record<string, unknown> = {},
): ReactNode => createElement(Text, { style, ...props }, content);

const paragraphs = (content: string, style: PrintStyle = {}): ReactNode[] =>
  paragraphsIn(content).map((line) =>
    text(line, { marginBottom: 4, ...style }),
  );

const box = (style: PrintStyle, children: ReactNode[]) =>
  createElement(View, { style }, ...children);

export const exportReplyToPdf = async (reply: ReplyDocument): Promise<Blob> => {
  const fontFamily = await manuscriptPdfFontStack('Times New Roman');
  const label = (content: string, color = '#000000') =>
    text(
      content,
      { color, fontSize: 10, fontWeight: 700, marginBottom: 2, marginTop: 6 },
      { minPresenceAhead: 30 },
    );
  const children: ReactNode[] = [
    text(reply.title, { fontSize: 15, fontWeight: 700, marginBottom: 6 }),
    ...(reply.draftNotice === null
      ? []
      : [
          text(reply.draftNotice, {
            color: '#b3261e',
            fontWeight: 700,
            marginBottom: 6,
          }),
        ]),
    ...reply.details.map((detail) => text(detail)),
    ...reply.reviewers.flatMap(({ name, entries }) => [
      text(
        name,
        { fontSize: 13, fontWeight: 700, marginTop: 18 },
        { minPresenceAhead: 60 },
      ),
      ...entries.flatMap((entry) => [
        text(
          `${REPLY_LABELS.comment} ${entry.number}`,
          { fontSize: 11, fontWeight: 700, marginBottom: 3, marginTop: 12 },
          { minPresenceAhead: 40 },
        ),
        box(
          {
            borderLeftColor: '#a6a6a6',
            borderLeftWidth: 2,
            paddingLeft: 8,
          },
          paragraphs(entry.comment, { color: '#555555', fontStyle: 'italic' }),
        ),
        label(REPLY_LABELS.reply),
        ...paragraphs(entry.reply || '[No reply yet]'),
        label(REPLY_LABELS.change, CHANGE_COLOR),
        box({ paddingLeft: 24 }, [
          ...paragraphs(
            entry.change || (entry.hasNoChange ? NO_CHANGE_TEXT : ''),
            { color: CHANGE_COLOR },
          ),
          ...entry.passages.flatMap(({ place, text: passage }) => [
            text(
              place,
              { color: CHANGE_COLOR, fontWeight: 700 },
              { minPresenceAhead: 20 },
            ),
            ...paragraphs(passage, { color: CHANGE_COLOR }),
          ]),
        ]),
      ]),
    ]),
    createElement(Text, {
      fixed: true,
      render: ({ pageNumber }: { pageNumber: number }) => String(pageNumber),
      style: {
        fontSize: 10,
        left: PAGE_MARGIN_POINTS,
        // The page's own spacing gives a line drawn late no height.
        lineHeight: 1.2,
        position: 'absolute',
        right: PAGE_MARGIN_POINTS,
        textAlign: 'center',
        top: A4_HEIGHT_POINTS - 48,
      },
    }),
  ];
  const page = createElement(
    Page,
    {
      size: 'A4',
      style: {
        // react-pdf takes a stack of families; its types name only one.
        fontFamily: fontFamily as unknown as string,
        fontSize: 11,
        lineHeight: 1.35,
        padding: PAGE_MARGIN_POINTS,
      },
    },
    ...children,
  );
  return pdf(createElement(Document, { title: reply.title }, page)).toBlob();
};
