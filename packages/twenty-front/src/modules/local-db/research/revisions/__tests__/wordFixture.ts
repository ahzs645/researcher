import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Math as WordMath,
  MathRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from 'docx';

// Small Word files with one of everything the paper export writes.

export type WordBlock =
  | { kind: 'text'; text: string; level?: 1 | 2; italics?: boolean }
  | { kind: 'item'; text: string; list?: number }
  | { kind: 'link'; text: string; href: string }
  | { kind: 'equation'; text: string; label: string }
  | { kind: 'picture'; bytes: number[] }
  | { kind: 'table'; rows: string[][] };

const paragraphOf = (block: WordBlock): Paragraph | Table => {
  switch (block.kind) {
    case 'text':
      return new Paragraph({
        ...(block.level === undefined
          ? {}
          : {
              heading:
                block.level === 1
                  ? HeadingLevel.HEADING_1
                  : HeadingLevel.HEADING_2,
            }),
        // Raised text and an equation in the middle of a sentence.
        children: block.text.split(/(\^\d+|\$[^$]+\$)/).map((part) =>
          part.startsWith('$')
            ? new WordMath({ children: [new MathRun(part.slice(1, -1))] })
            : new TextRun({
                text: part.replace(/^\^/, ''),
                superScript: part.startsWith('^'),
                italics: block.italics,
              }),
        ),
      });
    case 'item':
      return new Paragraph({
        children: [new TextRun(block.text)],
        numbering: {
          reference: 'numbers',
          level: 0,
          instance: block.list ?? 1,
        },
      });
    case 'link':
      return new Paragraph({
        children: [
          new TextRun('See '),
          new ExternalHyperlink({
            link: block.href,
            children: [new TextRun(block.text)],
          }),
          new TextRun(' for more.'),
        ],
      });
    case 'equation':
      return new Paragraph({
        children: [
          new WordMath({ children: [new MathRun(block.text)] }),
          new TextRun({ text: block.label }),
        ],
      });
    case 'picture':
      return new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new ImageRun({
            type: 'png',
            data: new Uint8Array(block.bytes),
            transformation: { width: 10, height: 10 },
          }),
        ],
      });
    case 'table':
      return new Table({
        columnWidths: block.rows[0].map(() => 1000),
        rows: block.rows.map(
          (cells, index) =>
            new TableRow({
              tableHeader: index === 0,
              children: cells.map(
                (text) =>
                  new TableCell({ children: [new Paragraph({ text })] }),
              ),
            }),
        ),
      });
  }
};

export const wordFile = async (blocks: WordBlock[]): Promise<Uint8Array> =>
  new Uint8Array(
    await Packer.toBuffer(
      new Document({
        numbering: {
          config: [
            {
              reference: 'numbers',
              levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.' }],
            },
          ],
        },
        sections: [{ children: blocks.map(paragraphOf) }],
      }),
    ),
  );

export const text = (value: string, extra: object = {}): WordBlock => ({
  kind: 'text',
  text: value,
  ...extra,
});
