import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  type IParagraphOptions,
  Packer,
  PageNumber,
  Paragraph,
  TextRun,
} from 'docx';

import {
  NO_CHANGE_TEXT,
  paragraphsIn,
  REPLY_LABELS,
  type ReplyDocument,
} from './replyDocument';

// Comment, response and change each look different in ink, slant and
// indentation, so they stay apart in black and white too.

const FONT = 'Times New Roman';
const COMMENT_COLOR = '555555';
const CHANGE_COLOR = '0B3FD1';

const label = (text: string, color?: string) =>
  new Paragraph({
    keepNext: true,
    spacing: { before: 120, after: 40 },
    children: [new TextRun({ text, bold: true, size: 20, color })],
  });

const styledParagraphs = (
  text: string,
  run: { italics?: boolean; color?: string },
  paragraph: Partial<IParagraphOptions> = {},
) =>
  paragraphsIn(text).map(
    (line) =>
      new Paragraph({
        spacing: { after: 80, line: 276 },
        ...paragraph,
        children: [new TextRun({ text: line, ...run })],
      }),
  );

export const exportReplyToWord = async (
  reply: ReplyDocument,
): Promise<Blob> => {
  const commentLook = {
    indent: { left: 240 },
    border: {
      left: {
        style: BorderStyle.SINGLE,
        color: 'A6A6A6',
        size: 12,
        space: 8,
      },
    },
  };
  const changeLook = { indent: { left: 480 } };
  const children = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [new TextRun(reply.title)],
    }),
    ...(reply.draftNotice === null
      ? []
      : [
          new Paragraph({
            spacing: { after: 160 },
            children: [
              new TextRun({
                text: reply.draftNotice,
                bold: true,
                color: 'B3261E',
              }),
            ],
          }),
        ]),
    ...reply.details.map(
      (detail) => new Paragraph({ children: [new TextRun(detail)] }),
    ),
    ...reply.reviewers.flatMap(({ name, entries }) => [
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun(name)],
      }),
      ...entries.flatMap((entry) => [
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          children: [new TextRun(`${REPLY_LABELS.comment} ${entry.number}`)],
        }),
        ...styledParagraphs(
          entry.comment,
          { italics: true, color: COMMENT_COLOR },
          commentLook,
        ),
        label(REPLY_LABELS.reply),
        ...styledParagraphs(entry.reply || '[No reply yet]', {}),
        label(REPLY_LABELS.change, CHANGE_COLOR),
        ...styledParagraphs(
          entry.change || (entry.hasNoChange ? NO_CHANGE_TEXT : ''),
          { color: CHANGE_COLOR },
          changeLook,
        ),
        ...entry.passages.flatMap(({ place, text }) => [
          new Paragraph({
            ...changeLook,
            keepNext: true,
            spacing: { before: 40 },
            children: [
              new TextRun({ text: place, bold: true, color: CHANGE_COLOR }),
            ],
          }),
          ...styledParagraphs(text, { color: CHANGE_COLOR }, changeLook),
        ]),
      ]),
    ]),
  ];
  const heading = (size: number, before: number) => ({
    run: { font: FONT, size, bold: true, color: '000000' },
    paragraph: { keepNext: true, spacing: { before, after: 80 } },
  });
  return Packer.toBlob(
    new Document({
      title: reply.title,
      styles: {
        default: {
          document: { run: { font: FONT, size: 22 } },
          title: heading(30, 0),
          heading1: heading(26, 360),
          heading2: heading(22, 240),
        },
      },
      sections: [
        {
          properties: { page: { size: { width: 11906, height: 16838 } } },
          footers: {
            default: new Footer({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ children: [PageNumber.CURRENT] })],
                }),
              ],
            }),
          },
          children,
        },
      ],
    }),
  );
};
