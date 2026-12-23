// Pure document → manuscript-structure importer. Turns a Markdown / plain-text
// document (or the WordprocessingML extracted from a .docx) into
// `manuscriptSection` drafts so an existing paper can be *brought in* instead of
// retyped — the #1 gap that kept real `.docx` / `.pdf` papers out of the
// composer. No backend, no dependencies: the binary `.docx` unzip lives in a
// thin browser module (`manuscriptDocxFile.ts`); everything here is
// string-in / structure-out and unit-tested.

import { countWords } from './manuscriptAssembly';
import { assetPlacementMarker } from './manuscriptAssetPlacement';
import {
  escapeManuscriptTableCellSpanMarker,
  TABLE_SPAN_LEFT_MARKER,
  TABLE_SPAN_UP_MARKER,
} from './manuscriptTableGrid';
import { gridToMarkdownTable } from './manuscriptTables';
import { wrapManuscriptScript } from './manuscriptScripts';
import {
  wordInlineMarkdown,
  wordInlinePieces,
  wordPlainText,
  type WordCharacterStyle,
  type WordInlinePiece,
} from './manuscriptWordInline';
import {
  createWordListMarkers,
  wordListReference,
  type WordListReference,
  type WordNumbering,
} from './manuscriptWordLists';
import { type WordFileNotice } from './manuscriptWordNotices';
import { type PortableResearchPaperManifest } from './manuscriptPortableManifest';
import { type AssetKind } from './manuscriptTypes';

export type ImportedSectionDraft = {
  name: string;
  sectionType: string;
  placement: string;
  content: string;
  orderIndex: number;
  level?: number;
  wordCount: number;
  includeInExport: boolean;
  status?: string;
  wordLimit?: number;
  optionalGroup?: string;
  notes?: string;
  refKey?: string;
};

export type ImportedDocument = {
  title?: string;
  authorLine?: string;
  affiliations?: string;
  correspondingAuthor?: string;
  // Title-page furniture the composer renders verbatim under the author block
  // (degree statements, submission dates, student numbers).
  titlePageExtraLines?: string[];
  sections: ImportedSectionDraft[];
  warnings?: string[];
  // What a Word file holds that the import leaves behind or takes as final.
  fileNotices?: WordFileNotice[];
  stats?: {
    equationCount: number;
    embeddedImageCount: number;
    tableCount: number;
  };
  // Exact body lines that the import map deliberately demoted from captions.
  // Asset extraction must preserve them as prose instead of reclassifying them.
  suppressedAssetLineSignatures?: string[];
  portablePackage?: PortableResearchPaperManifest;
};

export type ImportedFigureDraft = {
  name: string;
  assetKind: AssetKind;
  placement: 'MAIN' | 'SUPPLEMENT';
  refKey: string;
  caption: string;
  sourceLabel?: string;
  sectionOrderIndex?: number;
  tableData?: string;
  equationLatex?: string;
  diagramSource?: string;
  imageSource: 'NONE' | 'UPLOAD' | 'DIAGRAM' | 'URL' | 'DATASET' | 'GENERATED';
  datasetId?: string;
  dataLinks?: string;
  optionalGroup?: string;
  notes?: string;
  imageUrl?: string;
  altText?: string;
  credit?: string;
  widthPercent?: number;
  orderIndex: number;
};

// Heading text → section type + placement. Order matters: the first rule whose
// pattern matches the (numbering-stripped, lower-cased) heading wins, so more
// specific phrases sit above generic ones.
type SectionRule = {
  sectionType: string;
  placement: string;
  pattern: RegExp;
};

const SECTION_RULES: SectionRule[] = [
  {
    sectionType: 'SUPPLEMENT',
    placement: 'SUPPLEMENT',
    pattern: /^s\d+(?:\.\d+)*(?:[.):]|\s)/,
  },
  {
    sectionType: 'TITLE_PAGE',
    placement: 'FRONT_MATTER',
    pattern: /^title page\b/,
  },
  {
    sectionType: 'ABSTRACT',
    placement: 'FRONT_MATTER',
    pattern: /^(abstract|summary|synopsis)\b/,
  },
  {
    sectionType: 'KEYWORDS',
    placement: 'FRONT_MATTER',
    pattern: /^(keywords|key words|index terms)\b/,
  },
  {
    sectionType: 'DATA_AVAILABILITY',
    placement: 'BACK_MATTER',
    pattern: /(data|code)\s+(and\s+code\s+)?availability|availability of data/,
  },
  {
    sectionType: 'AUTHOR_CONTRIBUTIONS',
    placement: 'BACK_MATTER',
    pattern: /author\s+contributions?|credit author/,
  },
  {
    sectionType: 'CONFLICTS',
    placement: 'BACK_MATTER',
    pattern:
      /conflicts?\s+of\s+interest|competing\s+interests?|declaration of (competing|interest)/,
  },
  {
    sectionType: 'ETHICS',
    placement: 'BACK_MATTER',
    // "Consent for publication" is a separate ICMJE statement from "consent to
    // participate"; both belong to ETHICS, not to the main text.
    pattern:
      /ethic(s|al)|institutional review|irb\b|consent (?:to participate|for publication)|informed consent/,
  },
  {
    sectionType: 'FUNDING',
    placement: 'BACK_MATTER',
    pattern: /^funding\b|financial support|funding statement/,
  },
  {
    sectionType: 'ACKNOWLEDGMENTS',
    placement: 'BACK_MATTER',
    pattern: /acknowledge?ments?|acknowledgements?/,
  },
  {
    sectionType: 'REFERENCES',
    placement: 'BACK_MATTER',
    pattern:
      /^(references|bibliography|works cited|literature cited|reference list)\b/,
  },
  {
    sectionType: 'SUPPLEMENT',
    placement: 'SUPPLEMENT',
    pattern: /supplement(ary|al)?|supporting information/,
  },
  {
    sectionType: 'APPENDIX',
    placement: 'SUPPLEMENT',
    pattern: /^(appendix|appendices|annex)\b/,
  },
  {
    sectionType: 'INTRODUCTION',
    placement: 'MAIN',
    pattern: /^(introduction|intro)\b/,
  },
  {
    sectionType: 'BACKGROUND',
    placement: 'MAIN',
    pattern:
      /^(related work|literature review|background|prior work|theoretical framework)\b/,
  },
  {
    sectionType: 'METHODS',
    placement: 'MAIN',
    pattern:
      /(methodolog|^methods?\b|materials and methods|experimental|study design|data and methods|study (?:area|site|location)|participants and|procedure)/,
  },
  {
    sectionType: 'RESULTS',
    placement: 'MAIN',
    pattern: /^(results|findings)\b|results and/,
  },
  {
    sectionType: 'DISCUSSION',
    placement: 'MAIN',
    pattern: /^discussion\b|discussion and/,
  },
  {
    sectionType: 'CONCLUSION',
    placement: 'MAIN',
    pattern:
      /^(conclusion|conclusions|concluding remarks|summary and conclusion)/,
  },
];

// Numeric headings in manuscripts commonly omit punctuation ("1 Introduction",
// "2.1 Sampling"). Keep stored names independent from source numbering so the
// export profile can renumber sections after reordering. Roman/letter markers
// still require punctuation so a real heading such as "A modular workflow" is
// never mistaken for an outline label.
const stripHeadingNumbering = (heading: string): string =>
  heading
    .replace(
      /^\s*(?:(?:\d+(?:\.\d+)*)(?:[.):]\s*|\s+)|(?:[ivxlcdm]+|[a-z])[.):]\s*)/i,
      '',
    )
    .trim();

// "S1", "S2.1:" — the numbering of a supplement. The section keeps its place
// in the supplement and is numbered again on export.
const SUPPLEMENT_NUMBER = /^\s*S\d+(?:\.\d+)*(?:[.):]\s*|\s+)(?=\S)/;

const importedSectionName = (heading: string): string =>
  plainHeadingText(
    stripHeadingNumbering(heading).replace(SUPPLEMENT_NUMBER, ''),
  );

// A name is shown in lists and matched against others, so it holds no Markdown.
// Raised and lowered characters keep their invisible markers.
const plainHeadingText = (markdown: string): string =>
  markdown
    .replace(
      /<(sup|sub)>([^<>]*)<\/\1>/gi,
      (_match, tag: string, text: string) =>
        wrapManuscriptScript(
          text,
          tag.toLowerCase() === 'sup' ? 'SUPERSCRIPT' : 'SUBSCRIPT',
        ),
    )
    .replace(/\[([^\]]+)\]\((?:<[^>]*>|[^)\s]*)\)/g, '$1')
    .replace(/(\*{1,3})(?=\S)([^*]+?)(?<=\S)\1/g, '$2')
    .replace(/__(?=\S)([^_]+?)(?<=\S)__/g, '$1')
    .replace(/\\([*_`$#])/g, (match, sign: string) =>
      sign === '$' ? match : sign,
    )
    .trim();

const normalizeHeading = (heading: string): string =>
  stripHeadingNumbering(heading).toLowerCase();

export const classifyHeading = (
  heading: string,
): { sectionType: string; placement: string } => {
  const normalized = normalizeHeading(heading);
  const rule = SECTION_RULES.find((candidate) =>
    candidate.pattern.test(normalized),
  );
  return rule
    ? { sectionType: rule.sectionType, placement: rule.placement }
    : { sectionType: 'OTHER', placement: 'MAIN' };
};

type Block = { heading: string | null; level: number; body: string };

const HEADING_RE = /^(#{1,6})\s+(.*\S)\s*$/;
// A bold-only line ("**Methods**") is a common heading style in pasted Word text.
const BOLD_HEADING_RE = /^\*\*((?:(?!\*\*).)+)\*\*$/;

// Split raw Markdown/plain text into heading-delimited blocks, preserving the
// body under each heading verbatim (tables, lists, math and citations included).
const splitIntoBlocks = (text: string): Block[] => {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let current: Block = { heading: null, level: 0, body: '' };
  const pushCurrent = () => {
    current.body = current.body.replace(/\n{3,}/g, '\n\n').trim();
    if (current.heading !== null || current.body.length > 0)
      blocks.push(current);
  };

  for (const line of lines) {
    const hashMatch = HEADING_RE.exec(line);
    const boldLine =
      hashMatch === null ? BOLD_HEADING_RE.exec(line.trim()) : null;
    // A sentence set in bold is emphasis, not the name of what follows.
    const boldMatch =
      boldLine !== null && isProseLike(stripHeadingNumbering(boldLine[1]))
        ? null
        : boldLine;
    if (hashMatch !== null) {
      pushCurrent();
      current = {
        heading: hashMatch[2].trim(),
        level: hashMatch[1].length,
        body: '',
      };
    } else if (boldMatch !== null) {
      pushCurrent();
      current = { heading: boldMatch[1].trim(), level: 2, body: '' };
    } else {
      current.body += `${line}\n`;
    }
  }
  pushCurrent();
  return blocks;
};

const draftFromBlock = (
  heading: string,
  body: string,
  orderIndex: number,
  level: number,
): ImportedSectionDraft => {
  const { sectionType, placement } = classifyHeading(heading);
  return {
    name: importedSectionName(heading),
    sectionType,
    placement,
    content: body,
    orderIndex,
    // Neither is a part of the section printed before it.
    level:
      sectionType === 'ABSTRACT' || sectionType === 'KEYWORDS'
        ? 1
        : Math.min(3, Math.max(1, level || 1)),
    wordCount: countWords(body),
    includeInExport: true,
  };
};

const SUPPLEMENT_MARKER =
  /^(?:supplement|supplementa(?:ry|l) (?:materials?|information)|supporting information)$/i;

// The line that opens a supplement is not a section of it: everything after it
// belongs to the supplement, and the line is printed again on export.
const absorbSupplementMarker = (
  sections: ImportedSectionDraft[],
): ImportedSectionDraft[] => {
  const markerIndex = sections.findIndex(
    (section, index) =>
      SUPPLEMENT_MARKER.test(section.name) &&
      section.content.length === 0 &&
      index < sections.length - 1,
  );
  if (markerIndex < 0) return sections;
  return sections
    .filter((_section, index) => index !== markerIndex)
    .map((section, orderIndex) => ({
      ...section,
      orderIndex,
      ...(orderIndex >= markerIndex && section.sectionType !== 'REFERENCES'
        ? {
            placement: 'SUPPLEMENT',
            sectionType:
              section.sectionType === 'OTHER'
                ? 'SUPPLEMENT'
                : section.sectionType,
          }
        : {}),
    }));
};

const STRUCTURAL_SECTION_TYPES = new Set([
  'ABSTRACT',
  'KEYWORDS',
  'INTRODUCTION',
  'TITLE_PAGE',
]);

export const applyLeadingFrontMatterPlacement = (
  sections: ImportedSectionDraft[],
): ImportedSectionDraft[] => {
  const firstStructuralIndex = sections.findIndex((section) =>
    STRUCTURAL_SECTION_TYPES.has(section.sectionType),
  );
  if (firstStructuralIndex < 0) return sections;

  return sections.map((section, index) =>
    index < firstStructuralIndex &&
    section.sectionType === 'OTHER' &&
    section.wordCount < 40
      ? { ...section, placement: 'FRONT_MATTER' }
      : section,
  );
};

// Parse a Markdown / plain-text document into a title + ordered section drafts.
// Rules (documented because they are the import contract):
//  - The document **title** is the first top-level (shallowest) heading when it
//    carries no body of its own, or — if the text opens with un-headed prose —
//    that opening line.
//  - Every other heading starts a section, classified by its text.
//  - A document with no headings at all becomes one "Body" section (OTHER).
export const parseMarkdownDocument = (text: string): ImportedDocument => {
  const blocks = splitIntoBlocks(text);
  if (blocks.length === 0) return { sections: [] };

  let title: string | undefined;
  let startIndex = 0;

  const first = blocks[0];
  if (first.heading === null) {
    // Opening prose with no heading: first line is the title; the remainder
    // (if any) becomes a leading untyped section.
    const [firstLine, ...rest] = first.body.split('\n');
    title = plainHeadingText(firstLine) || undefined;
    const remainder = rest.join('\n').trim();
    if (remainder.length > 0) {
      // The title page is a top-level part of the document, not a subsection of
      // whatever heading happens to follow it.
      first.heading = 'Title page';
      first.level = 1;
      first.body = remainder;
    } else {
      startIndex = 1;
    }
  } else {
    const minLevel = Math.min(...blocks.map((block) => block.level || 99));
    const firstClassification = classifyHeading(first.heading);
    // The only heading at the top level, over sections one level down. A short
    // section name there is a document of one section instead.
    const isSoleTopHeading =
      first.level === 1 &&
      blocks.length > 1 &&
      blocks.slice(1).every((block) => block.level > 1) &&
      (firstClassification.sectionType === 'OTHER' ||
        first.heading.length >= 40);
    const isLeadingDocumentTitle =
      isSoleTopHeading ||
      (firstClassification.sectionType === 'OTHER' &&
        (first.body.length === 0 || first.heading.length >= 40));
    if (
      (first.level === minLevel && first.body.length === 0) ||
      isLeadingDocumentTitle
    ) {
      title = plainHeadingText(first.heading);
      if (first.body.length > 0) {
        first.heading = 'Title page';
        first.level = 1;
      } else {
        startIndex = 1;
      }
    }
  }

  // A document whose own top-level headings are Word's "Heading 2" is still a
  // document with top-level headings. Anchor the shallowest one at 1 so the
  // outline depth an author sees matches the one they wrote, instead of every
  // section exporting one level deeper than the title it sits under.
  // The title page, abstract and keywords stand outside that outline.
  const outline = blocks.slice(startIndex).filter((block, index) => {
    if (title !== undefined && startIndex === 0 && index === 0) return false;
    const { sectionType } = classifyHeading(block.heading ?? '');
    return sectionType !== 'ABSTRACT' && sectionType !== 'KEYWORDS';
  });
  const shallowest = Math.min(...outline.map((block) => block.level || 1));
  if (Number.isFinite(shallowest) && shallowest > 1) {
    for (const block of outline) {
      block.level = Math.max(1, (block.level || 1) - (shallowest - 1));
    }
  }

  const sections: ImportedSectionDraft[] = [];
  // "2.1 Sampling sites" under "2 Method" is still Method: an unrecognised
  // subsection inherits its nearest classified body ancestor instead of falling
  // to OTHER/MAIN. Front and back matter never adopt children — a subsection of
  // the title page or the references is not more title page.
  let parent: { level: number; sectionType: string; placement: string } | null =
    null;
  for (let index = startIndex; index < blocks.length; index += 1) {
    const block = blocks[index];
    const heading = block.heading ?? 'Body';
    if (block.body.length === 0 && block.heading === null) continue;

    const draft = draftFromBlock(
      heading,
      block.body,
      sections.length,
      block.level,
    );
    const blockLevel = block.level || 1;
    if (draft.sectionType !== 'OTHER') {
      parent =
        draft.placement === 'MAIN' || draft.placement === 'SUPPLEMENT'
          ? {
              level: blockLevel,
              sectionType: draft.sectionType,
              placement: draft.placement,
            }
          : null;
      sections.push(draft);
      continue;
    }
    sections.push(
      parent !== null && blockLevel > parent.level
        ? {
            ...draft,
            sectionType: parent.sectionType,
            placement: parent.placement,
          }
        : draft,
    );
  }

  return {
    title,
    sections: applyLeadingFrontMatterPlacement(
      absorbSupplementMarker(sections),
    ),
  };
};

// ── WordprocessingML (.docx body) → Markdown ────────────────────────────────
// The .docx zip is opened by the browser glue; this turns its `word/document.xml`
// into Markdown that `parseMarkdownDocument` then structures. Pure string work so
// it is unit-testable without a real Office file.

export type WordStyleDefinition = {
  name: string;
  headingLevel: number;
  // A list the style itself belongs to ("List Bullet").
  list?: WordListReference;
};

export type WordImportOptions = {
  styles?: Record<string, WordStyleDefinition>;
  imageByRelationshipId?: Record<string, { dataUrl: string; altText: string }>;
  hyperlinkByRelationshipId?: Record<string, string>;
  characterStyles?: Record<string, WordCharacterStyle>;
  numbering?: WordNumbering;
};

export type WordMarkdownBlock = {
  kind: 'paragraph' | 'table' | 'synthetic';
  markdown: string;
  styleId?: string;
  styleName?: string;
  sourceHeadingLevel?: number;
  headingSource?: 'style' | 'semantic' | 'bold';
};

export const parseWordStyleDefinitions = (
  stylesXml: string,
): Record<string, WordStyleDefinition> => {
  const definitions: Record<string, WordStyleDefinition> = {};
  const styles = stylesXml.match(/<w:style\b[\s\S]*?<\/w:style>/g) ?? [];

  for (const styleXml of styles) {
    const styleId = /w:styleId="([^"]+)"/.exec(styleXml)?.[1];
    if (styleId === undefined) continue;
    const name = /<w:name\b[^>]*w:val="([^"]+)"/.exec(styleXml)?.[1] ?? styleId;
    const outlineLevel = Number(
      /<w:outlineLvl\b[^>]*w:val="([0-8])"/.exec(styleXml)?.[1] ?? '-1',
    );
    const headingMatch = /heading\s*([1-6])/i.exec(`${styleId} ${name}`);
    const headingLevel =
      headingMatch !== null
        ? Number(headingMatch[1])
        : outlineLevel >= 0
          ? outlineLevel + 1
          : /^(title|article title)$/i.test(name)
            ? 1
            : 0;

    const list = wordListReference(styleXml);
    definitions[styleId] = {
      name,
      headingLevel,
      ...(list === undefined ? {} : { list }),
    };
  }

  return definitions;
};

// Named character styles that set bold or italics ("Strong", "Emphasis").
export const parseWordCharacterStyles = (
  stylesXml: string,
): Record<string, WordCharacterStyle> =>
  Object.fromEntries(
    (stylesXml.match(/<w:style\b[\s\S]*?<\/w:style>/g) ?? []).flatMap(
      (styleXml) => {
        const styleId = /w:styleId="([^"]+)"/.exec(styleXml)?.[1];
        if (
          styleId === undefined ||
          !/<w:style\b[^>]*w:type="character"/.test(styleXml)
        ) {
          return [];
        }
        const isOn = (name: string) =>
          new RegExp(
            `<w:${name}(?:\\s*/)?>|<w:${name}\\s(?![^>]*w:val="(?:0|false)")[^>]*>`,
          ).test(styleXml);
        const style = { bold: isOn('b'), italic: isOn('i') };
        return style.bold || style.italic ? [[styleId, style]] : [];
      },
    ),
  );

const isTitleStyle = (styleId: string, styleName: string | undefined) =>
  /^(?:article )?title$/i.test(styleName ?? styleId);

const headingLevelFromStyle = (
  styleVal: string,
  styles: Record<string, WordStyleDefinition>,
): number => {
  const definedLevel = styles[styleVal]?.headingLevel ?? 0;
  if (definedLevel > 0) return definedLevel;
  const heading = /^heading\s*([1-6])/i.exec(styleVal);
  if (heading !== null) return Number(heading[1]);
  if (/^title$/i.test(styleVal)) return 1;
  return 0;
};

const paragraphImages = (
  paragraphXml: string,
  imageByRelationshipId: WordImportOptions['imageByRelationshipId'],
): string[] => {
  if (imageByRelationshipId === undefined) return [];
  const relationshipIds = [
    ...paragraphXml.matchAll(/<a:blip\b[^>]*r:embed="([^"]+)"/g),
  ].map((match) => match[1]);

  return relationshipIds.flatMap((relationshipId) => {
    const image = imageByRelationshipId[relationshipId];
    return image === undefined
      ? []
      : [`![${image.altText.replace(/[\[\]]/g, '')}](${image.dataUrl})`];
  });
};

const isProseLike = (text: string): boolean =>
  text.length > 120 || /[.!?]\s+\S/.test(text) || /[.!?]$/.test(text);

// A heading style is the author's own word for it, so only a whole paragraph
// of prose set in one is read as text.
const isStyledProse = (text: string): boolean =>
  text.length > 250 || (text.length > 120 && /[.!?]\s+\S|\.$/.test(text));

const semanticHeadingLevel = (heading: string): number => {
  // The dot of "1. Introduction" does not end a sentence.
  const text = stripHeadingNumbering(heading);
  if (text.length > 100 || /[.!?]\s+\S/.test(text)) return 0;
  const classification = classifyHeading(text);
  return classification.sectionType === 'OTHER' ? 0 : 2;
};

const isAllBold = (pieces: WordInlinePiece[]): boolean => {
  const texts = pieces.filter(
    (piece) => piece.kind === 'text' && piece.text.trim().length > 0,
  );
  return (
    texts.length > 0 &&
    texts.every((piece) => piece.kind === 'text' && piece.bold)
  );
};

// Word thesis templates end a body paragraph with `<w:br/>` followed by a fully
// bold run so the next heading keeps its page break. Such headings
// ("Acknowledgment", "Data Availability") only survive import if that trailing
// run is split back out, so keep the gate narrow: every run after the last break
// must be bold, short, and must not read like a sentence.
const splitTrailingBoldHeading = (
  pieces: WordInlinePiece[],
): { body: WordInlinePiece[]; heading: string } | null => {
  let index = pieces.length - 1;
  while (index >= 0) {
    const piece = pieces[index];
    if (piece.kind === 'text' && piece.text.includes('\n')) break;
    index -= 1;
  }
  const piece = pieces[index];
  if (piece === undefined || piece.kind !== 'text') return null;
  const breakIndex = piece.text.lastIndexOf('\n');
  const body: WordInlinePiece[] = [
    ...pieces.slice(0, index),
    { ...piece, text: piece.text.slice(0, breakIndex) },
  ];
  const trailing: WordInlinePiece[] = [
    { ...piece, text: piece.text.slice(breakIndex + 1) },
    ...pieces.slice(index + 1),
  ];
  if (trailing.some(({ kind }) => kind === 'math') || !isAllBold(trailing)) {
    return null;
  }
  const heading = wordPlainText(trailing).trim();
  if (heading.length > 100 || isProseLike(heading)) return null;
  return wordPlainText(body).trim().length === 0 ? null : { body, heading };
};

const headingBlock = (
  text: string,
  provenance: Pick<WordMarkdownBlock, 'styleId' | 'styleName'>,
): WordMarkdownBlock => {
  const level = semanticHeadingLevel(text) || 3;
  return {
    kind: 'paragraph',
    markdown: `\n${'#'.repeat(level)} ${text}\n`,
    ...provenance,
    sourceHeadingLevel: level,
    headingSource: level === 3 ? 'bold' : 'semantic',
  };
};

// Only the number, and at most a full stop, beside a formula: `τ = L (3)`.
const EQUATION_LABEL =
  /^[.,;]?\s*\(((?:S|[A-Z]\.?)?\d+(?:\.\d+)*[a-z]?)\)\s*[.,;]?$/;

// A formula with nothing but its number or a comma around it stands on its own.
const displayMathMarkdown = (pieces: WordInlinePiece[]): string[] | null => {
  const formulas = pieces.flatMap((piece) =>
    piece.kind === 'math' ? [piece.latex] : [],
  );
  if (formulas.length === 0) return null;
  const text = wordPlainText(pieces).trim();
  if (text.length === 0) return formulas.map((latex) => `$$${latex}$$`);
  if (formulas.length > 1) return null;
  const label = EQUATION_LABEL.exec(text)?.[1];
  if (label !== undefined) return [`$$${formulas[0]} \\tag{${label}}$$`];
  return /^[.,;:]$/.test(text) ? [`$$${formulas[0]}${text}$$`] : null;
};

// "**Site.**" alone on a line is how pasted text marks a heading. In a Word
// paragraph it is only bold, so it takes the other spelling of bold.
const protectBoldLines = (markdown: string): string =>
  markdown
    .split('\n')
    .map((line) => {
      const match = BOLD_HEADING_RE.exec(line.trim());
      return match === null || isProseLike(match[1]) ? line : `__${match[1]}__`;
    })
    .join('\n');

const isImportedCaption = (
  text: string,
  styleId: string,
  styleName: string | undefined,
): boolean =>
  /^caption$/i.test(styleName ?? styleId) ||
  (['FIGURE', 'TABLE'] as const).some(
    (kind) => parseImportedAssetCaption(text, kind)?.explicitLabel === true,
  );

type WordParagraphContext = {
  options: WordImportOptions;
  // The styled title takes level 1, so every heading sits one level below it.
  hasTitle: boolean;
  isReferenceEntry: boolean;
  // Between the title and the first heading, bold lines are names, not
  // headings.
  isTitlePage: boolean;
  lists: ReturnType<typeof createWordListMarkers>;
};

const wordParagraphToMarkdown = (
  paragraphXml: string,
  {
    options,
    hasTitle,
    isReferenceEntry,
    isTitlePage,
    lists,
  }: WordParagraphContext,
): WordMarkdownBlock[] => {
  const styleMatch = /<w:pStyle\b[^>]*w:val="([^"]*)"/.exec(paragraphXml);
  const styleId = styleMatch?.[1] ?? '';
  const styleName = options.styles?.[styleId]?.name;
  const isTitle = isTitleStyle(styleId, styleName);
  const level = headingLevelFromStyle(styleId, options.styles ?? {});
  const allPieces = wordInlinePieces(paragraphXml, options);
  const images = paragraphImages(paragraphXml, options.imageByRelationshipId);

  const provenance = {
    ...(styleId.length > 0 ? { styleId } : {}),
    ...(styleName !== undefined ? { styleName } : {}),
  };

  const hasMath = allPieces.some(({ kind }) => kind === 'math');
  if (
    wordPlainText(allPieces).trim().length === 0 &&
    images.length === 0 &&
    !hasMath
  ) {
    return [{ kind: 'paragraph', markdown: '', ...provenance }];
  }

  // A trailing bold run after a line break is the next heading, not the tail of
  // this paragraph — emit it as its own block.
  const split = splitTrailingBoldHeading(allPieces);
  const pieces = split?.body ?? allPieces;
  const text = wordPlainText(pieces).trim();
  const trailingBlocks =
    split === null ? [] : [headingBlock(split.heading, provenance)];

  if (/^keywords?\s*:/i.test(text)) {
    lists.end();
    return [
      {
        kind: 'paragraph',
        markdown: `\n## Keywords\n\n${text.replace(/^keywords?\s*:\s*/i, '')}\n`,
        ...provenance,
        sourceHeadingLevel: 2,
        headingSource: 'semantic',
      },
      ...trailingBlocks,
    ];
  }

  const displayMath = displayMathMarkdown(pieces);
  const properties = /<w:pPr\b[\s\S]*?<\/w:pPr>/.exec(paragraphXml)?.[0] ?? '';
  const list = /<w:numPr\b/.test(properties)
    ? wordListReference(properties)
    : options.styles?.[styleId]?.list;
  const detectedLevel = list === undefined ? semanticHeadingLevel(text) : 0;
  const isUnstyledCandidate =
    !hasMath && !isProseLike(stripHeadingNumbering(text));
  let headingSource: WordMarkdownBlock['headingSource'];
  let finalLevel = 0;
  // A multi-line paragraph is prose with breaks in it, never a single heading.
  if (displayMath === null && text.length > 0 && !text.includes('\n')) {
    if (level > 0 && !isStyledProse(text)) {
      finalLevel = isTitle ? 1 : Math.min(level, 3) + (hasTitle ? 1 : 0);
      headingSource = 'style';
    } else if (level === 0 && detectedLevel > 0 && isUnstyledCandidate) {
      finalLevel = detectedLevel;
      headingSource = 'semantic';
    } else if (
      level === 0 &&
      isUnstyledCandidate &&
      !isTitlePage &&
      isAllBold(pieces) &&
      text.length <= 100
    ) {
      finalLevel = 3;
      headingSource = 'bold';
    }
  }

  const isListItem =
    list !== undefined &&
    finalLevel === 0 &&
    text.length > 0 &&
    !isReferenceEntry;
  if (!isListItem) lists.end();

  const isCaption = isImportedCaption(text, styleId, styleName);
  const renderedText =
    finalLevel > 0
      ? `\n${'#'.repeat(finalLevel)} ${wordInlineMarkdown(pieces, 'heading').trim()}\n`
      : displayMath !== null
        ? displayMath.join('\n\n')
        : isReferenceEntry
          ? wordInlineMarkdown(pieces, 'plain').trim()
          : isCaption
            ? wordInlineMarkdown(pieces, 'caption').trim()
            : isTitlePage
              ? wordInlineMarkdown(pieces, 'heading').trim()
              : `${isListItem && list !== undefined ? lists.next(list) : ''}${protectBoldLines(
                  wordInlineMarkdown(pieces, 'markdown').trim(),
                )}`;

  return [
    {
      kind: 'paragraph',
      markdown: [renderedText, ...images]
        .filter((part) => part.trim().length > 0)
        .join('\n\n'),
      ...provenance,
      ...(finalLevel > 0 && headingSource !== undefined
        ? { sourceHeadingLevel: finalLevel, headingSource }
        : {}),
    },
    ...trailingBlocks,
  ];
};

// Word expresses merges as `w:gridSpan` (horizontal) and `w:vMerge`
// (vertical). Dropping them is what made a header like "Percent of Data
// Censored" land over a single column instead of the three it covers, so each
// covered slot becomes the continuation marker the grid model reads back.
const wordCellProperties = (
  cellXml: string,
): { gridSpan: number; verticalMergeContinues: boolean } => {
  const properties = /<w:tcPr\b[\s\S]*?<\/w:tcPr>/.exec(cellXml)?.[0] ?? '';
  const gridSpan = Number(
    /<w:gridSpan\b[^>]*w:val="(\d+)"/.exec(properties)?.[1] ?? '1',
  );
  const verticalMerge = /<w:vMerge\b[^>]*\/?>/.exec(properties)?.[0];
  return {
    gridSpan: Number.isFinite(gridSpan) && gridSpan > 0 ? gridSpan : 1,
    // `<w:vMerge/>` with no value, or `w:val="continue"`, continues the cell
    // above; only `w:val="restart"` opens a new one.
    verticalMergeContinues:
      verticalMerge !== undefined && !/w:val="restart"/.test(verticalMerge),
  };
};

const wordTableToMarkdown = (
  tableXml: string,
  options: WordImportOptions,
): string => {
  const rowMatches = [...tableXml.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)];
  const rows = rowMatches.map((rowMatch) =>
    [...rowMatch[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].flatMap(
      (cellMatch) => {
        const { gridSpan, verticalMergeContinues } = wordCellProperties(
          cellMatch[0],
        );
        const text = wordInlineMarkdown(
          wordInlinePieces(cellMatch[0], options),
          'caption',
        )
          .replace(/\s+/g, ' ')
          .trim();
        const anchor = verticalMergeContinues
          ? TABLE_SPAN_UP_MARKER
          : escapeManuscriptTableCellSpanMarker(text);
        return [
          anchor,
          ...Array.from({ length: gridSpan - 1 }, () => TABLE_SPAN_LEFT_MARKER),
        ];
      },
    ),
  );
  const grid = rows.filter((cells) => cells.length > 0);
  if (grid.length === 0) return '';
  // Word marks repeated header rows with `w:tblHeader`; a leading run of them
  // is the table's header deck.
  const headerFlags = rowMatches
    .filter((rowMatch) => rowMatch[0].includes('<w:tc'))
    .map((rowMatch) =>
      /<w:trPr\b[\s\S]*?<\/w:trPr>/.test(rowMatch[0])
        ? /<w:tblHeader\b(?![^>]*w:val="(?:0|false|off)")/.test(rowMatch[0])
        : false,
    );
  const declaredHeaderRows = headerFlags.findIndex((isHeader) => !isHeader);
  const declared =
    declaredHeaderRows > 0
      ? declaredHeaderRows
      : declaredHeaderRows === -1 && headerFlags.length > 0
        ? headerFlags.length
        : 1;
  // Most authors never switch on Word's "repeat header row", so a two-deck
  // header usually declares nothing. A horizontally merged cell in the top row
  // is the giveaway — it exists to caption the columns underneath it — so that
  // row and the one below it are the deck. Adjustable in the table editor.
  const topRowSpans =
    grid.length > 1 && grid[0].includes(TABLE_SPAN_LEFT_MARKER);
  const headerRows = Math.min(
    Math.max(declared, topRowSpans ? 2 : 1),
    Math.max(1, grid.length - 1),
  );
  return `\n${gridToMarkdownTable(grid, headerRows)}\n`;
};

const findMatchingTableEnd = (body: string, start: number): number => {
  const tableTag = /<\/?w:tbl\b[^>]*>/g;
  tableTag.lastIndex = start;
  let depth = 0;
  let match: RegExpExecArray | null;
  while ((match = tableTag.exec(body)) !== null) {
    if (match[0].startsWith('</')) {
      depth -= 1;
      if (depth === 0) return tableTag.lastIndex;
    } else {
      depth += 1;
    }
  }
  return body.length;
};

// Regex-only `<w:tbl>…</w:tbl>` matching stops at the first nested table end.
// Word uses nested tables for some layout-heavy scientific tables, so scan the
// body in document order and balance table tags before emitting a token.
const tokenizeWordBody = (body: string): string[] => {
  const tokens: string[] = [];
  let cursor = 0;

  while (cursor < body.length) {
    const tableStartMatch = /<w:tbl\b/g;
    tableStartMatch.lastIndex = cursor;
    const paragraphStartMatch = /<w:p\b/g;
    paragraphStartMatch.lastIndex = cursor;
    const tableStart = tableStartMatch.exec(body)?.index ?? -1;
    const paragraphStart = paragraphStartMatch.exec(body)?.index ?? -1;
    if (tableStart < 0 && paragraphStart < 0) break;

    if (
      tableStart >= 0 &&
      (paragraphStart < 0 || tableStart < paragraphStart)
    ) {
      const end = findMatchingTableEnd(body, tableStart);
      tokens.push(body.slice(tableStart, end));
      cursor = end;
      continue;
    }

    const openingTagEnd = body.indexOf('>', paragraphStart);
    if (
      openingTagEnd >= 0 &&
      body.slice(paragraphStart, openingTagEnd + 1).endsWith('/>')
    ) {
      tokens.push(body.slice(paragraphStart, openingTagEnd + 1));
      cursor = openingTagEnd + 1;
      continue;
    }

    const paragraphEnd = body.indexOf('</w:p>', paragraphStart);
    if (paragraphEnd < 0) break;
    const end = paragraphEnd + '</w:p>'.length;
    tokens.push(body.slice(paragraphStart, end));
    cursor = end;
  }

  return tokens;
};

const injectAbstractHeading = (
  blocks: WordMarkdownBlock[],
): WordMarkdownBlock[] => {
  if (blocks.some((block) => /^\s*#{1,6}\s+Abstract\b/i.test(block.markdown))) {
    return blocks;
  }
  const keywordsIndex = blocks.findIndex((block) =>
    /^\s*## Keywords\b/.test(block.markdown),
  );
  if (keywordsIndex < 0) return blocks;

  for (let index = keywordsIndex - 1; index >= 0; index -= 1) {
    const candidate = blocks[index].markdown.trim();
    if (candidate.startsWith('#')) continue;
    if (countWords(candidate) < 50) continue;
    return [
      ...blocks.slice(0, index),
      {
        kind: 'synthetic',
        markdown: '## Abstract',
        sourceHeadingLevel: 2,
        headingSource: 'semantic',
      },
      blocks[index],
      ...blocks.slice(index + 1),
    ];
  }
  return blocks;
};

const blockHeadingTexts = (block: WordMarkdownBlock): string[] =>
  block.markdown
    .split('\n')
    .map((line) => HEADING_RE.exec(line.trim())?.[2])
    .filter((heading): heading is string => heading !== undefined);

const AUTHOR_CONTRIBUTIONS_PROSE = /^all authors contributed\b/i;

// The "All authors contributed…" statement usually arrives unlabelled, but many
// journals' templates *do* carry a real heading. Synthesising one regardless
// produced a duplicate, empty "Author contributions" section.
const injectAuthorContributionsHeading = (
  blocks: WordMarkdownBlock[],
): WordMarkdownBlock[] => {
  const proseIndex = blocks.findIndex((block) =>
    AUTHOR_CONTRIBUTIONS_PROSE.test(block.markdown.trim()),
  );
  if (proseIndex < 0) return blocks;
  const hasRealHeading = blocks.some((block) =>
    blockHeadingTexts(block).some(
      (heading) =>
        classifyHeading(heading).sectionType === 'AUTHOR_CONTRIBUTIONS',
    ),
  );
  if (hasRealHeading) return blocks;

  return [
    ...blocks.slice(0, proseIndex),
    {
      kind: 'synthetic',
      markdown: '## Author contributions',
      sourceHeadingLevel: 2,
      headingSource: 'semantic',
    },
    ...blocks.slice(proseIndex),
  ];
};

const removeDuplicateTitleBlocks = (
  blocks: WordMarkdownBlock[],
): WordMarkdownBlock[] => {
  const normalizedBlockText = (block: WordMarkdownBlock): string =>
    block.markdown
      .trim()
      .replace(/^#{1,6}\s+/, '')
      .trim();
  const firstTitle = blocks
    .map(normalizedBlockText)
    .find((candidate) => candidate.length > 0);
  if (firstTitle === undefined) return blocks;

  let keptFirst = false;
  return blocks.filter((block) => {
    if (normalizedBlockText(block) !== firstTitle) return true;
    if (!keptFirst) {
      keptFirst = true;
      return true;
    }
    return false;
  });
};

// Read the file as Word shows it once every tracked change is accepted: what
// was deleted, or moved away to where it is read again, is not text any more.
// A text box is stored twice, the second time for old versions of Word.
const acceptWordChanges = (documentXml: string): string =>
  documentXml
    .replace(
      /<w:(del|moveFrom)(?=[\s>])(?:[^>"]|"[^"]*")*?(?<!\/)>[\s\S]*?<\/w:\1>/g,
      '',
    )
    .replace(/<mc:Fallback\b[^>]*>[\s\S]*?<\/mc:Fallback>/g, '');

export const parseWordMlToMarkdownBlocks = (
  documentXml: string,
  options: WordImportOptions = {},
): WordMarkdownBlock[] => {
  const acceptedXml = acceptWordChanges(documentXml);
  const body =
    /<w:body\b[\s\S]*?<\/w:body>/.exec(acceptedXml)?.[0] ?? acceptedXml;
  const tokens = tokenizeWordBody(body);
  const lists = createWordListMarkers(options.numbering ?? {});
  const hasTitle = tokens.some((token) => {
    const styleId = /<w:pStyle\b[^>]*w:val="([^"]*)"/.exec(token)?.[1];
    return (
      styleId !== undefined &&
      token.startsWith('<w:p') &&
      isTitleStyle(styleId, options.styles?.[styleId]?.name) &&
      wordPlainText(wordInlinePieces(token)).trim().length > 0
    );
  });
  const out: WordMarkdownBlock[] = [];
  let isReferenceEntry = false;
  let isTitlePage = false;
  for (const token of tokens) {
    if (token.startsWith('<w:tbl')) {
      lists.end();
      out.push({
        kind: 'table',
        markdown: wordTableToMarkdown(token, options),
      });
      continue;
    }
    const blocks = wordParagraphToMarkdown(token, {
      options,
      hasTitle,
      isReferenceEntry,
      isTitlePage,
      lists,
    });
    const headingBlockLevel = blocks.find(
      ({ sourceHeadingLevel }) => sourceHeadingLevel !== undefined,
    )?.sourceHeadingLevel;
    if (headingBlockLevel !== undefined) {
      isTitlePage = hasTitle && headingBlockLevel === 1;
    }
    for (const heading of blocks.flatMap(blockHeadingTexts)) {
      isReferenceEntry = classifyHeading(heading).sectionType === 'REFERENCES';
    }
    out.push(...blocks);
  }
  return injectAuthorContributionsHeading(
    injectAbstractHeading(removeDuplicateTitleBlocks(out)),
  );
};

export const serializeWordMarkdownBlocks = (
  blocks: WordMarkdownBlock[],
): string =>
  blocks
    .map((block) => block.markdown)
    .join('\n')
    .replace(/^#{1,6}\s*$/gm, '')
    .replace(
      /^Figure 1\. Type your caption here\. Obtain permission and include the acknowledgement required by the copyright holder if a figure is being reproduced from another source\.?$/gim,
      '',
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export const parseWordMlToMarkdown = (
  documentXml: string,
  options: WordImportOptions = {},
): string =>
  serializeWordMarkdownBlocks(
    parseWordMlToMarkdownBlocks(documentXml, options),
  );

// ── Title-page metadata ────────────────────────────────────────────────────
// A thesis title page is a stack of one-line fragments ("by", the student
// number, the degree statement, the date). Word styles each of them like a
// heading, so every line used to become its own empty junk section. They are
// manuscript metadata: the author line, the affiliations and — for everything
// else — the ordered `titlePageExtraLines` the composer renders verbatim.

const TITLE_PAGE_CONNECTOR =
  /^(?:by|submitted by|presented by|prepared by|authors?)\s*[:.]?$/i;
const AFFILIATION_LINE =
  /universit|institut|department|faculty|college|school of|laborator|centre|center|hospital|academy|\bdivision of\b/i;
const DEGREE_STATEMENT =
  /thesis|dissertation|in partial fulfil|requirements for the degree|degree of\b/i;
const CORRESPONDING_LINE = /^\*?(?:corresponding author|correspondence)\s*:/i;

const isAuthorCandidate = (line: string): boolean =>
  line.length <= 200 &&
  !TITLE_PAGE_CONNECTOR.test(line) &&
  !DEGREE_STATEMENT.test(line) &&
  !AFFILIATION_LINE.test(line) &&
  !CORRESPONDING_LINE.test(line) &&
  !/^\d/.test(line);

type TitlePageMetadata = {
  sections: ImportedSectionDraft[];
  authorLine?: string;
  affiliations?: string;
  correspondingAuthor?: string;
  titlePageExtraLines?: string[];
};

const extractTitlePageMetadata = (
  allSections: ImportedSectionDraft[],
): TitlePageMetadata => {
  const titlePageIndex = allSections.findIndex(
    (section) => section.sectionType === 'TITLE_PAGE',
  );
  // Word styles each title-page fragment like a heading, so the leading run of
  // short untyped sections is title-page furniture, not content. Fold it away —
  // but only a *contiguous* run that still has real structure after it, so a
  // short leading section of a document that never reaches an abstract survives.
  const foldedIndexes = new Set<number>();
  let foldEnd = titlePageIndex + 1;
  for (let index = foldEnd; index < allSections.length; index += 1) {
    const section = allSections[index];
    if (section.sectionType !== 'OTHER' || section.wordCount > 12) break;
    foldedIndexes.add(index);
    foldEnd = index + 1;
  }
  if (
    !allSections
      .slice(foldEnd)
      .some((section) => STRUCTURAL_SECTION_TYPES.has(section.sectionType))
  ) {
    foldedIndexes.clear();
  }

  const contentLines = (section: ImportedSectionDraft | undefined): string[] =>
    (section?.content ?? '')
      .split('\n')
      .map((line) => plainHeadingText(line.replace(/^#{1,6}\s+/, '')))
      .filter((line) => line.length > 0);

  const lines = [
    ...contentLines(allSections[titlePageIndex]),
    ...[...foldedIndexes].flatMap((index) => [
      allSections[index].name,
      ...contentLines(allSections[index]),
    ]),
  ];

  const sections = allSections
    .filter((_section, index) => !foldedIndexes.has(index))
    .map((section, orderIndex) => ({ ...section, orderIndex }));
  if (lines.length === 0) return { sections };

  const connectorIndex = lines.findIndex((line) =>
    TITLE_PAGE_CONNECTOR.test(line),
  );
  const authorIndex = lines.findIndex(
    (line, index) => index > connectorIndex && isAuthorCandidate(line),
  );
  const authorLine = authorIndex >= 0 ? lines[authorIndex] : undefined;
  const correspondingIndex = lines.findIndex((line) =>
    CORRESPONDING_LINE.test(line),
  );
  const correspondingAuthor =
    correspondingIndex >= 0
      ? lines[correspondingIndex].replace(/^\*|\*$/g, '').trim()
      : undefined;
  const affiliationIndexes = new Set(
    lines
      .map((line, index) => ({ line, index }))
      .filter(
        ({ line, index }) =>
          index > authorIndex &&
          index !== correspondingIndex &&
          AFFILIATION_LINE.test(line) &&
          !DEGREE_STATEMENT.test(line),
      )
      .map(({ index }) => index),
  );
  const affiliationLines = lines.filter((_line, index) =>
    affiliationIndexes.has(index),
  );
  const extraLines = lines.filter(
    (_line, index) =>
      index !== authorIndex &&
      index !== correspondingIndex &&
      !affiliationIndexes.has(index),
  );

  return {
    sections,
    ...(authorLine !== undefined ? { authorLine } : {}),
    ...(affiliationLines.length > 0
      ? { affiliations: affiliationLines.join('\n') }
      : {}),
    ...(correspondingAuthor !== undefined ? { correspondingAuthor } : {}),
    ...(extraLines.length > 0 ? { titlePageExtraLines: extraLines } : {}),
  };
};

export const parseWordDocumentFromBlocks = (
  documentXml: string,
  blocks: WordMarkdownBlock[],
): ImportedDocument => {
  // Word's explicit Subtitle style is title-page furniture, never evidence
  // of authorship. Keep it outside the author heuristic and body headings.
  const firstBody = blocks.findIndex((block) =>
    ['ABSTRACT', 'INTRODUCTION', 'METHODS'].includes(
      classifyHeading(block.markdown.replace(/^\s*#{1,6}\s+/, '').trim())
        .sectionType,
    ),
  );
  const subtitles = blocks.filter(
    (block, index) =>
      (firstBody < 0 || index < firstBody) &&
      [block.styleId, block.styleName].some((style) =>
        /^subtitle$/i.test(style ?? ''),
      ),
  );
  const markdown = serializeWordMarkdownBlocks(
    blocks.filter((block) => !subtitles.includes(block)),
  );
  const document = parseMarkdownDocument(markdown);
  const equationCount = (documentXml.match(/<m:oMath\b/g) ?? []).length;
  const embeddedImageCount = (
    markdown.match(/!\[[^\]]*\]\(data:image\//g) ?? []
  ).length;
  const tableCount = (documentXml.match(/<w:tbl\b/g) ?? []).length;
  const warnings: string[] = [];

  if (document.sections.length <= 1) {
    warnings.push(
      'Few semantic sections were detected. Review the section names and types before importing.',
    );
  }
  if (embeddedImageCount === 0 && /<w:drawing\b/.test(documentXml)) {
    warnings.push(
      'The document contains images that could not be resolved from the DOCX package.',
    );
  }

  const { sections, ...titlePageMetadata } = extractTitlePageMetadata(
    document.sections,
  );

  return {
    ...document,
    sections,
    ...titlePageMetadata,
    ...(subtitles.length > 0
      ? {
          titlePageExtraLines: [
            ...subtitles.map((block) =>
              block.markdown.replace(/^\s*#{1,6}\s+/, '').trim(),
            ),
            ...(titlePageMetadata.titlePageExtraLines ?? []),
          ],
        }
      : {}),
    warnings,
    stats: { equationCount, embeddedImageCount, tableCount },
  };
};

export const parseWordDocument = (
  documentXml: string,
  options: WordImportOptions = {},
): ImportedDocument =>
  parseWordDocumentFromBlocks(
    documentXml,
    parseWordMlToMarkdownBlocks(documentXml, options),
  );

// ── Lift standalone tables into numbered figure records ─────────────────────
// An imported GFM table sitting in a section body is data, not prose. This pulls
// each one out into a `figure` (TABLE) draft and leaves an exact-position
// `[[asset:refKey]]` marker in its place, so it renders once at the source
// location instead of being appended to the end of the section.

const TABLE_SEPARATOR = /^\|?[\s:|-]+\|?$/;
const isTableLine = (line: string): boolean => line.trim().includes('|');

export type ImportedAssetCaption = {
  caption: string;
  sourceLabel?: string;
  explicitLabel: boolean;
};

export const parseImportedAssetCaption = (
  line: string,
  kind: 'FIGURE' | 'TABLE',
): ImportedAssetCaption | null => {
  const prefix = kind === 'FIGURE' ? '(?:fig(?:ure)?)' : '(?:table|tbl)';
  const match = new RegExp(
    `^\\s*${prefix}\\s*\\.?\\s*(?:([sS]?\\d+(?:\\.\\d+)*(?:[a-z])?)\\s*([.:)])?\\s*)?(.*)$`,
    'i',
  ).exec(line);
  if (match === null) return null;
  let sourceLabel = match[1]?.replace(/^s/i, 'S');
  let explicitLabel = match[2] !== undefined;
  let caption = match[3].trim();
  const embeddedSourceLabel =
    /^(?:fig(?:ure)?|table|tbl)?\s*\.?\s*(S?\d+(?:\.\d+)+)(?:([.:)])\s*|\s+)(.*)$/i.exec(
      caption,
    );
  if (embeddedSourceLabel !== null) {
    sourceLabel = embeddedSourceLabel[1].replace(/^s/i, 'S');
    explicitLabel = embeddedSourceLabel[2] !== undefined;
    caption = embeddedSourceLabel[3].trim();
  }
  return {
    caption,
    explicitLabel,
    ...(sourceLabel !== undefined ? { sourceLabel } : {}),
  };
};

const importedAssetRefKey = (
  kind: 'FIGURE' | 'TABLE',
  sourceLabel: string | undefined,
  order: number,
): string =>
  sourceLabel === undefined
    ? `imported-${kind.toLowerCase()}-${order}`
    : `imported-${kind.toLowerCase()}-${sourceLabel
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')}`;

export const extractTablesToFigures = (
  sections: ImportedSectionDraft[],
  startOrderIndex = 0,
  usedRefKeys: Set<string> = new Set<string>(),
  suppressedAssetLineSignatures: ReadonlySet<string> = new Set<string>(),
): { sections: ImportedSectionDraft[]; figures: ImportedFigureDraft[] } => {
  const figures: ImportedFigureDraft[] = [];
  let order = startOrderIndex;

  const nextSections = sections.map((section) => {
    const lines = section.content.split('\n');
    const out: string[] = [];
    for (let index = 0; index < lines.length; index += 1) {
      // Find a maximal run of consecutive table lines.
      if (isTableLine(lines[index])) {
        let end = index;
        while (end < lines.length && isTableLine(lines[end])) end += 1;
        const block = lines.slice(index, end);
        const hasSeparator = block.some((line) =>
          TABLE_SEPARATOR.test(line.trim()),
        );
        if (hasSeparator && block.length >= 2) {
          // Adopt a caption from either side of the table; Word templates use
          // both conventions depending on the target journal.
          let caption = '';
          let captionInfo: ImportedAssetCaption | null = null;
          let previousIndex = out.length - 1;
          while (
            previousIndex >= 0 &&
            (out[previousIndex]?.trim() ?? '').length === 0
          ) {
            previousIndex -= 1;
          }
          const previous = out[previousIndex]?.trim() ?? '';
          const captionMatch = suppressedAssetLineSignatures.has(previous)
            ? null
            : parseImportedAssetCaption(previous, 'TABLE');
          let captionIndex = end;
          while (
            captionIndex < lines.length &&
            lines[captionIndex].trim().length === 0
          ) {
            captionIndex += 1;
          }
          const following = lines[captionIndex]?.trim() ?? '';
          const followingMatch = suppressedAssetLineSignatures.has(following)
            ? null
            : parseImportedAssetCaption(following, 'TABLE');
          const preferFollowing =
            followingMatch !== null &&
            followingMatch.explicitLabel &&
            captionMatch?.explicitLabel !== true;
          if (captionMatch !== null && !preferFollowing) {
            captionInfo = captionMatch;
            caption = captionMatch.caption;
            out.splice(previousIndex);
          } else if (followingMatch !== null) {
            captionInfo = followingMatch;
            caption = followingMatch.caption;
            end = captionIndex + 1;
          }
          order += 1;
          const sourceLabel = captionInfo?.sourceLabel;
          const refKeyBase = importedAssetRefKey('TABLE', sourceLabel, order);
          let refKey = refKeyBase;
          let duplicateIndex = 2;
          while (usedRefKeys.has(refKey)) {
            refKey = `${refKeyBase}-${duplicateIndex}`;
            duplicateIndex += 1;
          }
          usedRefKeys.add(refKey);
          const supplement =
            section.placement === 'SUPPLEMENT' || /^S/i.test(sourceLabel ?? '');
          figures.push({
            name: caption || `Imported table ${order}`,
            assetKind: 'TABLE',
            placement: supplement ? 'SUPPLEMENT' : 'MAIN',
            refKey,
            caption,
            ...(sourceLabel !== undefined ? { sourceLabel } : {}),
            sectionOrderIndex: section.orderIndex,
            tableData: block.join('\n').trim(),
            imageSource: 'NONE',
            orderIndex: order - 1,
          });
          out.push(assetPlacementMarker(refKey));
          index = end - 1;
          continue;
        }
      }
      out.push(lines[index]);
    }
    return {
      ...section,
      content: out
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    };
  });

  return { sections: nextSections, figures };
};

// ── Lift embedded DOCX images into numbered figure records ─────────────────

const IMAGE_LINE = /^!\[([^\]]*)\]\((data:image\/[^)]+)\)$/i;
export const extractImagesToFigures = (
  sections: ImportedSectionDraft[],
  startOrderIndex = 0,
  usedRefKeys: Set<string> = new Set<string>(),
  suppressedAssetLineSignatures: ReadonlySet<string> = new Set<string>(),
): { sections: ImportedSectionDraft[]; figures: ImportedFigureDraft[] } => {
  const figures: ImportedFigureDraft[] = [];
  let order = startOrderIndex;

  const nextSections = sections.map((section) => {
    const lines = section.content.split('\n');
    const out: string[] = [];

    for (let index = 0; index < lines.length; index += 1) {
      const imageMatch = IMAGE_LINE.exec(lines[index].trim());
      if (imageMatch === null) {
        out.push(lines[index]);
        continue;
      }

      let caption = '';
      let captionInfo: ImportedAssetCaption | null = null;
      let previousCaptionIndex = out.length - 1;
      while (
        previousCaptionIndex >= 0 &&
        (out[previousCaptionIndex]?.trim() ?? '').length === 0
      ) {
        previousCaptionIndex -= 1;
      }
      const previousLine = out[previousCaptionIndex]?.trim() ?? '';
      const previousCaption = suppressedAssetLineSignatures.has(previousLine)
        ? null
        : parseImportedAssetCaption(previousLine, 'FIGURE');
      let nextCaptionIndex = index + 1;
      while (
        nextCaptionIndex < lines.length &&
        (lines[nextCaptionIndex]?.trim() ?? '').length === 0
      ) {
        nextCaptionIndex += 1;
      }
      const nextLine = lines[nextCaptionIndex]?.trim() ?? '';
      const nextCaption = suppressedAssetLineSignatures.has(nextLine)
        ? null
        : parseImportedAssetCaption(nextLine, 'FIGURE');
      const preferNext =
        nextCaption !== null &&
        nextCaption.explicitLabel &&
        previousCaption?.explicitLabel !== true;
      if (previousCaption !== null && !preferNext) {
        captionInfo = previousCaption;
        caption = previousCaption.caption;
        out.splice(previousCaptionIndex);
      } else if (nextCaption !== null) {
        captionInfo = nextCaption;
        caption = nextCaption.caption;
        index = nextCaptionIndex;
      }

      order += 1;
      const sourceLabel = captionInfo?.sourceLabel;
      const refKeyBase = importedAssetRefKey('FIGURE', sourceLabel, order);
      let refKey = refKeyBase;
      let duplicateIndex = 2;
      while (usedRefKeys.has(refKey)) {
        refKey = `${refKeyBase}-${duplicateIndex}`;
        duplicateIndex += 1;
      }
      usedRefKeys.add(refKey);
      const altText = imageMatch[1].trim();
      const supplement =
        section.placement === 'SUPPLEMENT' || /^S/i.test(sourceLabel ?? '');
      figures.push({
        name: caption || altText || `Imported figure ${order}`,
        assetKind: 'FIGURE',
        placement: supplement ? 'SUPPLEMENT' : 'MAIN',
        refKey,
        caption,
        ...(sourceLabel !== undefined ? { sourceLabel } : {}),
        sectionOrderIndex: section.orderIndex,
        imageSource: 'UPLOAD',
        imageUrl: imageMatch[2],
        altText,
        orderIndex: order - 1,
      });
      out.push(assetPlacementMarker(refKey));
    }

    const content = out
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { ...section, content, wordCount: countWords(content) };
  });

  return { sections: nextSections, figures };
};

// ── Lift numbered equations into equation records ──────────────────────────
// `$$τ = L \tag{3}$$` came from a formula with "(3)" beside it. As a record it
// is numbered again on export, and "Eq. (3)" in the text follows it. Any other
// label ("A2", "3a") stays typed with the formula.
const NUMBERED_EQUATION = /^\$\$([\s\S]*?)\s*\\tag\{(S?\d+)\}\$\$$/;

export const extractNumberedEquations = (
  sections: ImportedSectionDraft[],
  startOrderIndex = 0,
  usedRefKeys: Set<string> = new Set<string>(),
): { sections: ImportedSectionDraft[]; figures: ImportedFigureDraft[] } => {
  const figures: ImportedFigureDraft[] = [];
  const nextSections = sections.map((section) => {
    const content = section.content
      .split('\n')
      .map((line) => {
        const match = NUMBERED_EQUATION.exec(line.trim());
        if (match === null) return line;
        const [, latex, sourceLabel] = match;
        const refKeyBase = `imported-equation-${sourceLabel.toLowerCase()}`;
        let refKey = refKeyBase;
        for (let index = 2; usedRefKeys.has(refKey); index += 1) {
          refKey = `${refKeyBase}-${index}`;
        }
        usedRefKeys.add(refKey);
        figures.push({
          name: `Equation ${sourceLabel}`,
          assetKind: 'EQUATION',
          placement: section.placement === 'SUPPLEMENT' ? 'SUPPLEMENT' : 'MAIN',
          refKey,
          caption: '',
          sourceLabel,
          sectionOrderIndex: section.orderIndex,
          equationLatex: latex.trim(),
          imageSource: 'NONE',
          orderIndex: startOrderIndex + figures.length,
        });
        return assetPlacementMarker(refKey);
      })
      .join('\n');
    return content === section.content ? section : { ...section, content };
  });
  return { sections: nextSections, figures };
};

// A scientific draft can intentionally carry caption placeholders before the
// artwork exists. Promote explicit labels ("Figure 3. …") to real linked asset
// records so later image replacement and renumbering work without re-importing.
export const extractCaptionOnlyFigures = (
  sections: ImportedSectionDraft[],
  startOrderIndex = 0,
  usedRefKeys: Set<string> = new Set<string>(),
  suppressedAssetLineSignatures: ReadonlySet<string> = new Set<string>(),
): { sections: ImportedSectionDraft[]; figures: ImportedFigureDraft[] } => {
  const figures: ImportedFigureDraft[] = [];
  let order = startOrderIndex;

  const nextSections = sections.map((section) => {
    const out = section.content.split('\n').map((line) => {
      if (suppressedAssetLineSignatures.has(line.trim())) return line;
      const captionInfo = parseImportedAssetCaption(line.trim(), 'FIGURE');
      if (
        captionInfo === null ||
        !captionInfo.explicitLabel ||
        captionInfo.caption.length === 0
      ) {
        return line;
      }
      order += 1;
      const refKeyBase = importedAssetRefKey(
        'FIGURE',
        captionInfo.sourceLabel,
        order,
      );
      let refKey = refKeyBase;
      let duplicateIndex = 2;
      while (usedRefKeys.has(refKey)) {
        refKey = `${refKeyBase}-${duplicateIndex}`;
        duplicateIndex += 1;
      }
      usedRefKeys.add(refKey);
      const supplement =
        section.placement === 'SUPPLEMENT' ||
        /^S/i.test(captionInfo.sourceLabel ?? '');
      figures.push({
        name: captionInfo.caption,
        assetKind: 'FIGURE',
        placement: supplement ? 'SUPPLEMENT' : 'MAIN',
        refKey,
        caption: captionInfo.caption,
        ...(captionInfo.sourceLabel !== undefined
          ? { sourceLabel: captionInfo.sourceLabel }
          : {}),
        sectionOrderIndex: section.orderIndex,
        imageSource: 'NONE',
        orderIndex: order - 1,
      });
      return assetPlacementMarker(refKey);
    });
    const content = out
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { ...section, content, wordCount: countWords(content) };
  });

  return { sections: nextSections, figures };
};

// A reference is a keyword plus a label list: "Fig. 2.6b", "Figures 8 & 9",
// "Tables 1, 3 and 5", "Figures 8–10". The list tail stays inside the match so
// every number links individually — a half-linked list ("[#…] & 9") leaves the
// unlinked number rendering the *source* number, which renumbering then makes
// wrong.
const ASSET_REFERENCE_LIST =
  /S?\d+(?:\.\d+)*[a-z]?(?:(?:\s*(?:,|&|and|–|—))+\s*S?\d+(?:\.\d+)*[a-z]?)*/i;
const IMPORTED_FIGURE_REFERENCE = new RegExp(
  `\\b(?:fig(?:ure)?s?)\\.?\\s+(${ASSET_REFERENCE_LIST.source})`,
  'gi',
);
const IMPORTED_TABLE_REFERENCE = new RegExp(
  `\\b(?:tables?|tbls?)\\.?\\s+(${ASSET_REFERENCE_LIST.source})`,
  'gi',
);
// "Eq. (3)", "Equation 3", "Eqs. (1) and (2)". A link prints as "(3)", so the
// word before it stays in the text.
const IMPORTED_EQUATION_REFERENCE =
  /\b((?:eqs?|eqns?|equations?)\b\.?\s*)(\(S?\d+\)|S?\d+(?![\d.]*\d))((?:\s*(?:,|and|&)\s*\(S?\d+\))*)/gi;
const LIST_TOKEN = /S?\d+(?:\.\d+)*[a-z]?/gi;
const LIST_TOKEN_PARTS = /^(S?\d+(?:\.\d+)*)([a-z])?$/i;
const RANGE_GAP = /^\s*[–—]\s*$/;

// Ranges only expand when every intermediate integer exists as a label — a
// gappy range ("Figures 8–12" with no 9 in the source) stays literal rather
// than inventing links.
const MAX_RANGE_EXPANSION = 20;

type AssetReferenceToken = {
  text: string;
  index: number;
  label: string;
  panel?: string;
};

const assetReferenceTokens = (listText: string): AssetReferenceToken[] => {
  LIST_TOKEN.lastIndex = 0;
  const tokens: AssetReferenceToken[] = [];
  for (
    let match = LIST_TOKEN.exec(listText);
    match !== null;
    match = LIST_TOKEN.exec(listText)
  ) {
    const parts = LIST_TOKEN_PARTS.exec(match[0]);
    if (parts === null) continue;
    tokens.push({
      text: match[0],
      index: match.index,
      label: parts[1],
      ...(parts[2] !== undefined ? { panel: parts[2] } : {}),
    });
  }
  return tokens;
};

const plainRangeValue = (token: AssetReferenceToken): number | null =>
  token.panel === undefined && /^\d+$/.test(token.label)
    ? Number.parseInt(token.label, 10)
    : null;

// Convert source-visible labels ("Fig. 2.6b", "Fig. S2.18") into stable
// asset references. The optional panel suffix remains outside the token, so a
// reordered composite figure renders as the new number plus the same panel.
export const linkImportedAssetReferences = (
  sections: ImportedSectionDraft[],
  figures: ImportedFigureDraft[],
): {
  sections: ImportedSectionDraft[];
  figures: ImportedFigureDraft[];
  linkedCount: number;
} => {
  const byKind = new Map<string, ImportedFigureDraft>();
  const aliasLabels = new Map<string, Set<string>>();
  for (const figure of figures) {
    if (figure.sourceLabel === undefined) continue;
    const normalizedLabel = figure.sourceLabel.toLowerCase();
    const key = `${figure.assetKind}:${normalizedLabel}`;
    if (!byKind.has(key)) byKind.set(key, figure);
    const suffix = /^s\d+\.(\d+)$/i.exec(figure.sourceLabel)?.[1];
    const mainSuffix = /^\d+\.(\d+)$/i.exec(figure.sourceLabel)?.[1];
    const alias = suffix !== undefined ? `s${suffix}` : mainSuffix;
    if (alias !== undefined) {
      const aliasKey = `${figure.assetKind}:${alias.toLowerCase()}`;
      const labels = aliasLabels.get(aliasKey) ?? new Set<string>();
      labels.add(normalizedLabel);
      aliasLabels.set(aliasKey, labels);
    }
  }
  for (const [aliasKey, labels] of aliasLabels) {
    if (labels.size !== 1 || byKind.has(aliasKey)) continue;
    const [label] = labels;
    const kind = aliasKey.slice(0, aliasKey.indexOf(':'));
    const target = byKind.get(`${kind}:${label}`);
    if (target !== undefined) byKind.set(aliasKey, target);
  }

  const linkToken = (
    kind: 'FIGURE' | 'TABLE',
    label: string,
    panel: string | undefined,
  ): string | null => {
    const fullLabel = `${label}${panel ?? ''}`.toLowerCase();
    const exact = byKind.get(`${kind}:${fullLabel}`);
    const base = byKind.get(`${kind}:${label.toLowerCase()}`);
    const target = exact ?? base;
    if (target === undefined) return null;
    return `[#${target.refKey}]${exact === undefined ? (panel ?? '') : ''}`;
  };

  let linkedCount = 0;
  const replace = (
    content: string,
    kind: 'FIGURE' | 'TABLE',
    pattern: RegExp,
  ): string =>
    content.replace(pattern, (original: string, rawList: string) => {
      const keyword = original.slice(0, original.length - rawList.length);
      const tokens = assetReferenceTokens(rawList);
      if (tokens.length === 0) return original;

      const linkedByIndex = new Map<number, string>();
      tokens.forEach((token, tokenIndex) => {
        const linked = linkToken(kind, token.label, token.panel);
        if (linked !== null) linkedByIndex.set(tokenIndex, linked);
      });

      let result = '';
      let cursor = 0;
      tokens.forEach((token, tokenIndex) => {
        const gapText = rawList.slice(cursor, token.index);
        result += gapText;
        // Expand en/em-dash ranges, but only when both endpoints linked and
        // every integer in the span resolves — otherwise the gap stays as the
        // source wrote it.
        if (tokenIndex > 0 && RANGE_GAP.test(gapText)) {
          const previous = tokens[tokenIndex - 1];
          const start = plainRangeValue(previous);
          const end = plainRangeValue(token);
          if (
            start !== null &&
            end !== null &&
            end > start &&
            end - start <= MAX_RANGE_EXPANSION &&
            linkedByIndex.has(tokenIndex - 1) &&
            linkedByIndex.has(tokenIndex)
          ) {
            const middles: string[] = [];
            let allResolve = true;
            for (let value = start + 1; value < end; value += 1) {
              const linked = linkToken(kind, String(value), undefined);
              if (linked === null) {
                allResolve = false;
                break;
              }
              middles.push(linked);
            }
            if (allResolve && middles.length > 0) {
              const dash = gapText.trim();
              result += middles.map((linked) => `${linked}${dash}`).join('');
              linkedCount += middles.length;
            }
          }
        }
        const linked = linkedByIndex.get(tokenIndex);
        if (linked !== undefined) linkedCount += 1;
        result += linked ?? token.text;
        cursor = token.index + token.text.length;
      });
      result += rawList.slice(cursor);
      // The keyword ("Fig.") is replaced by the linked token, which renders
      // the full label ("Figure 1") — keep it only when the head number
      // itself didn't resolve.
      return linkedByIndex.has(0) ? result : keyword + result;
    });

  const linkAssets = (text: string): string =>
    replace(
      replace(text, 'FIGURE', IMPORTED_FIGURE_REFERENCE),
      'TABLE',
      IMPORTED_TABLE_REFERENCE,
    );
  const linkedFigures = figures.map((figure) => ({
    ...figure,
    caption: linkAssets(figure.caption),
  }));
  const linkedSections = sections.map((section) => {
    const withTables = linkAssets(section.content);
    const linkEquationNumber = (typed: string): string => {
      const target = byKind.get(
        `EQUATION:${typed.replace(/[()]/g, '').toLowerCase()}`,
      );
      if (target === undefined) return typed;
      linkedCount += 1;
      return `[#${target.refKey}]`;
    };
    const content = withTables.replace(
      IMPORTED_EQUATION_REFERENCE,
      (_match, words: string, number: string, others: string) =>
        [
          words,
          linkEquationNumber(number),
          others.replace(/\(S?\d+\)/gi, linkEquationNumber),
        ].join(''),
    );
    return { ...section, content, wordCount: countWords(content) };
  });

  return { sections: linkedSections, figures: linkedFigures, linkedCount };
};
