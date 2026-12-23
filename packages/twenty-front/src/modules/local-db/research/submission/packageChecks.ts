import { createReferencePrinter } from '@/local-db/research/manuscript/printPaperReferences';
import { isNonEmptyString } from '@sniptt/guards';

import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import { isGraphKitSource } from '@/local-db/research/manuscript/manuscriptDiagram';
import { isHttpUrl } from '@/local-db/research/manuscript/manuscriptImages';
import {
  type SubmissionCheck,
  type SubmissionMaterials,
  type SubmissionReadiness,
  validateSubmission,
} from '@/local-db/research/manuscript/manuscriptSubmission';
import { printSubmissionMaterials } from '@/local-db/research/paper-text/printSubmissionMaterials';

import { contributionStatement, submissionAuthors } from './contributorDetails';
import {
  type JournalPackageDefinition,
  type PackageStage,
} from './journalPackageDefinition';
import { journalStatementStates } from './journalStatements';
import {
  type PackageManuscript,
  packageAnswers,
  SHORT_SUMMARY_MAXIMUM,
} from './packageDetails';
import {
  bitmapPixelSize,
  dataUrlBytes,
  figurePrintWidthMm,
  MILLIMETRES_PER_INCH,
  packageFigures,
} from './packageFigures';
import { printedSectionText } from './printedSectionText';
import {
  parseResearchAssets,
  normalizeDoi,
  referenceKeyOfAsset,
  RESEARCH_ASSET_KINDS,
} from './researchAssets';
import { findPlaceholders } from './submissionPlaceholders';

// Everything that has to be right before the files are made, in plain words
// and with the place to put it right. The checks of the general package run
// first; the ones this list says better are left out of it.

const SUPERSEDED = new Set([
  'artifact-SEPARATE_FIGURES',
  'author-contribution',
  'authors',
  'code-availability',
  'competing-section',
  'data-availability',
  'funding',
  'journal-requirement-SHORT_SUMMARY',
]);

export type PackageCheckInput = {
  // The whole paper, arranged for the journal and before it is split.
  bundle: ManuscriptBundle;
  // The paper's sections as the author keeps them, to point back to, from
  // `resolvePaperText`: with their numbers and without what is off.
  sections: ManuscriptBundle['sourceInput']['sections'];
  // As stored.
  manuscript: PackageManuscript;
  materials: SubmissionMaterials;
  definition: JournalPackageDefinition;
  stage: PackageStage;
  figureChecks?: SubmissionCheck[];
};

// The author's answers for the journal as they print, with the numbers of the
// paper and without what is switched off.
export const printPackageManuscript = (
  manuscript: PackageManuscript,
  bundle: ManuscriptBundle,
): PackageManuscript =>
  printSubmissionMaterials(
    manuscript,
    bundle.sourceInput.manuscript,
    bundle.paperText,
    bundle.style,
    createReferencePrinter(bundle),
  ).materials;

const quoted = (values: string[]): string =>
  `${values
    .slice(0, 3)
    .map((value) => (value.length > 70 ? `${value.slice(0, 69)}…` : value))
    .join(', ')}${values.length > 3 ? ` and ${values.length - 3} more` : ''}`;

const statementChecks = ({
  bundle,
  sections,
  manuscript,
  definition,
}: PackageCheckInput): SubmissionCheck[] => {
  const assets = parseResearchAssets(manuscript.researchAssets);
  const usedStatements = new Set<string>(
    RESEARCH_ASSET_KINDS.filter(({ value }) =>
      assets.some(({ kind }) => kind === value),
    ).map(({ statement }) => statement),
  );
  const states = journalStatementStates(
    sections,
    definition.statements,
    manuscript.competingInterests,
  );
  const hasRoles =
    contributionStatement(submissionAuthors(manuscript)).length > 0;
  return states.flatMap((state): SubmissionCheck[] => {
    const { statement, text, sectionId } = state;
    const check = (
      severity: SubmissionCheck['severity'],
      detail: string,
      target: SubmissionCheck['target'] = 'write',
    ): SubmissionCheck => ({
      id: `statement-${statement.heading}`,
      label: statement.heading,
      detail,
      severity,
      target,
      ...(sectionId === undefined ? {} : { sectionId }),
    });
    if (statement.need === 'JOURNAL') {
      return text.length > 0
        ? [
            check(
              'WARNING',
              'The journal writes this one. Take it out of the paper.',
            ),
          ]
        : [];
    }
    if (state.coveredBy !== undefined) return [];
    if (text.length === 0) {
      const isUsed =
        statement.need === 'IF_USED' && usedStatements.has(statement.heading);
      const isEmptySection = sectionId !== undefined;
      if (statement.need === 'REQUIRED' || isUsed) {
        return [
          check(
            'ERROR',
            `${isEmptySection ? 'The section is empty.' : 'The section is missing.'} ${statement.hint ?? ''}${
              statement.sectionType === 'AUTHOR_CONTRIBUTIONS' && hasRoles
                ? ' The roles are filled in and can write it.'
                : ''
            }`.trim(),
            isEmptySection ? 'write' : 'submission',
          ),
        ];
      }
      if (statement.need === 'EXPECTED' || isEmptySection) {
        return [
          check(
            'WARNING',
            `${isEmptySection ? 'The section is empty.' : 'There is no such section.'} ${statement.hint ?? ''}`.trim(),
            isEmptySection ? 'write' : 'submission',
          ),
        ];
      }
      return [];
    }
    const words = text.split(/\s+/).length;
    if (
      statement.maximumWords !== undefined &&
      words > statement.maximumWords
    ) {
      return [
        check(
          'ERROR',
          `${words} words. The journal takes ${statement.maximumWords}.`,
        ),
      ];
    }
    // Placeholders have a line of their own.
    if (state.placeholders.length > 0) return [];
    if (statement.sectionType === 'DATA_AVAILABILITY') {
      const hasLink =
        /https?:\/\/|\b10\.\d{4,9}\//.test(text) ||
        bundle.sourceInput.references.some(
          ({ citationKey, doi }) =>
            isNonEmptyString(citationKey) &&
            isNonEmptyString(doi) &&
            text.includes(`@${citationKey}`),
        );
      if (!hasLink) {
        return [
          check(
            'WARNING',
            'No DOI or link. The journal asks where the data can be found or, if they are not public, for a detailed explanation of why.',
          ),
        ];
      }
    }
    return [check('READY', 'In the paper')];
  });
};

const authorChecks = ({ manuscript }: PackageCheckInput): SubmissionCheck[] => {
  const authors = submissionAuthors(manuscript);
  const about = (
    name: string,
    severity: SubmissionCheck['severity'],
    detail: string,
  ): SubmissionCheck => ({
    id: `authors-${name}`,
    label: 'Authors',
    detail,
    severity,
    target: 'titlePage',
  });
  if (authors.length === 0) {
    return [about('missing', 'ERROR', 'Add the authors in order')];
  }
  const checks: SubmissionCheck[] = [];
  const shortened = authors.filter(({ name }) =>
    /^\p{Lu}\.?(?:[\s-]*\p{Lu}\.?)*\s+\S/u.test(name),
  );
  if (shortened.length > 0) {
    checks.push(
      about(
        'first-names',
        'WARNING',
        `The journal asks for full first names: ${quoted(shortened.map(({ name }) => name))}`,
      ),
    );
  }
  const withoutAffiliation = authors.filter(
    ({ affiliations }) => affiliations.length === 0,
  );
  if (withoutAffiliation.length > 0) {
    checks.push(
      about(
        'affiliations',
        'WARNING',
        `No affiliation: ${quoted(withoutAffiliation.map(({ name }) => name))}`,
      ),
    );
  }
  if (
    !authors.some(({ isCorresponding }) => isCorresponding) &&
    !isNonEmptyString(manuscript.correspondingAuthor?.trim())
  ) {
    checks.push(
      about('corresponding', 'ERROR', 'Choose the corresponding author'),
    );
  } else if (
    !/\S+@\S+\.\S+/.test(manuscript.correspondingAuthor ?? '') &&
    !authors.some(
      ({ isCorresponding, email }) =>
        isCorresponding && isNonEmptyString(email),
    )
  ) {
    checks.push(
      about(
        'corresponding-email',
        'WARNING',
        'The corresponding author has no email address',
      ),
    );
  }
  return checks.length > 0
    ? checks
    : [about('ready', 'READY', authors.map(({ name }) => name).join(', '))];
};

const assetChecks = ({
  bundle,
  manuscript,
  definition,
}: PackageCheckInput): SubmissionCheck[] => {
  const { references } = bundle.sourceInput;
  return parseResearchAssets(manuscript.researchAssets).flatMap(
    (asset, index): SubmissionCheck[] => {
      const label = asset.title.trim() || `Data and code, item ${index + 1}`;
      const about = (
        severity: SubmissionCheck['severity'],
        detail: string,
        target: SubmissionCheck['target'] = 'submission',
      ): SubmissionCheck => ({
        id: `asset-${asset.id}`,
        label,
        detail,
        severity,
        target,
      });
      if (asset.title.trim().length === 0) {
        return [about('ERROR', 'Give it a title')];
      }
      const hasDoi = normalizeDoi(asset.doi) !== undefined;
      if (isNonEmptyString(asset.doi) && !hasDoi) {
        return [about('ERROR', `“${asset.doi}” is not a DOI`)];
      }
      const hasLink = hasDoi || isHttpUrl(asset.url);
      if (!hasLink) {
        return isNonEmptyString(asset.accessNote)
          ? []
          : [
              about(
                'ERROR',
                'Add its DOI or link, or say why it is not public',
              ),
            ];
      }
      if (!hasDoi) {
        return [
          about(
            'WARNING',
            'A link without a DOI. The journal asks for a repository that gives a permanent identifier.',
          ),
        ];
      }
      if (!definition.citesDataAndCode) return [];
      const key = referenceKeyOfAsset(asset, references);
      if (key === undefined) {
        return [
          about(
            'WARNING',
            'Not in the reference list. The journal asks for data and code to be cited in the text and listed there.',
            'references',
          ),
        ];
      }
      if (!bundle.citedKeys.includes(key)) {
        return [
          about('WARNING', `The text never cites it. Add [@${key}].`, 'write'),
        ];
      }
      const referenceDoi = normalizeDoi(
        references.find(
          (reference) =>
            (reference.citationKey?.trim() || reference.id) === key,
        )?.doi,
      );
      // The reference can be the paper about the data instead of the data.
      return referenceDoi === normalizeDoi(asset.doi)
        ? [about('READY', 'Has a DOI and is cited')]
        : [
            about(
              'WARNING',
              referenceDoi === undefined
                ? `The reference ${key} has no DOI. Add ${normalizeDoi(asset.doi)} to it.`
                : `The reference ${key} has another DOI, ${referenceDoi}. Cite the data or code itself.`,
              'references',
            ),
          ];
    },
  );
};

const placeholderChecks = ({
  bundle,
  sections,
  manuscript,
  definition,
}: PackageCheckInput): SubmissionCheck[] => {
  const { shortSummary, aiUse, aiDeclaration } = packageAnswers(
    manuscript,
    bundle.style,
  );
  const places: {
    label: string;
    text: string | null | undefined;
    target: SubmissionCheck['target'];
    sectionId?: string;
  }[] = [
    { label: 'Title', text: bundle.metadata.title, target: 'titlePage' },
    { label: 'Authors', text: bundle.metadata.authors, target: 'titlePage' },
    {
      label: 'Affiliations',
      text: bundle.metadata.affiliations,
      target: 'titlePage',
    },
    {
      label: 'Corresponding author',
      text: bundle.metadata.correspondingAuthor,
      target: 'titlePage',
    },
    ...sections
      .filter((section) => section.includeInExport !== false)
      .map((section) => ({
        label: section.name ?? 'Section',
        text: `${section.name ?? ''}\n${printedSectionText(section)}`,
        target: 'write' as const,
        sectionId: section.id,
      })),
    ...(definition.statements.some(
      ({ sectionType }) => sectionType === 'CONFLICTS',
    )
      ? [
          {
            label: 'Competing interests',
            text: manuscript.competingInterests,
            target: 'submission' as const,
          },
        ]
      : []),
    ...bundle.numberedFigures.map((figure) => ({
      label: figure.label,
      text: [
        figure.caption,
        figure.tableData,
        figure.credit,
        figure.equationLatex,
      ].join('\n'),
      target: 'figures' as const,
    })),
    { label: 'Short summary', text: shortSummary, target: 'submission' },
    ...(aiUse === 'DECLARED'
      ? [
          {
            label: 'Use of AI tools',
            text: aiDeclaration,
            target: 'submission' as const,
          },
        ]
      : []),
  ];
  return places.flatMap(
    ({ label, text, target, sectionId }, index): SubmissionCheck[] => {
      const placeholders = findPlaceholders(text);
      return placeholders.length === 0
        ? []
        : [
            {
              id: `placeholder-${index}`,
              label,
              detail: `Still to be written: ${quoted(placeholders)}`,
              severity: 'ERROR',
              target,
              ...(sectionId === undefined ? {} : { sectionId }),
            },
          ];
    },
  );
};

// “Sect. 3.2” typed by hand stays 3.2 when the sections move.
const TYPED_REFERENCE =
  /(?<![\p{L}.])(?:Sect(?:s?\.|ions?)|Figs?\.|Figures?|Tables?|Eqs?\.|Equations?)[\s\u00a0]+\(?S?\d+(?:\.\d+)*\)?/gu;
const LINKED_WORDS = /(?<!!)\[([^\]@#][^\]]*)\]\((https?:\/\/[^)\s]+)\)/g;

const textChecks = ({ sections }: PackageCheckInput): SubmissionCheck[] =>
  sections
    .filter((section) => section.includeInExport !== false)
    .flatMap((section): SubmissionCheck[] => {
      // Not in code, and not where another paper's figure is meant.
      const text = printedSectionText(section)
        .replace(/```[\s\S]*?```|`[^`\n]*`/g, '')
        .replace(/\[@[^\]]*\]/g, '');
      const typed = [...text.matchAll(TYPED_REFERENCE)].map(([match]) => match);
      const linked = [...text.matchAll(LINKED_WORDS)]
        .filter(([, words]) => !/^https?:\/\/|^doi:|^10\./i.test(words.trim()))
        .map(([, words]) => words);
      const about = (id: string, detail: string): SubmissionCheck => ({
        id: `${id}-${section.id}`,
        label: section.name ?? 'Section',
        detail,
        severity: 'WARNING',
        target: 'write',
        sectionId: section.id,
      });
      return [
        ...(typed.length > 0
          ? [
              about(
                'typed-reference',
                `Numbers typed by hand do not follow when something moves: ${quoted(typed)}. Type / and choose Cross-reference for one that does. Leave it where another paper’s numbers are meant.`,
              ),
            ]
          : []),
        ...(linked.length > 0
          ? [
              about(
                'linked-words',
                `The journal asks for web addresses to be written out, not hidden behind words: ${quoted(linked)}`,
              ),
            ]
          : []),
      ];
    });

const answerChecks = ({
  bundle,
  sections,
  manuscript,
  definition,
  stage,
}: PackageCheckInput): SubmissionCheck[] => {
  const answers = packageAnswers(manuscript, bundle.style);
  const checks: SubmissionCheck[] = [];
  const about = (
    id: string,
    label: string,
    severity: SubmissionCheck['severity'],
    detail: string,
  ) => checks.push({ id, label, severity, detail, target: 'submission' });

  if (stage.files.includes('SHORT_SUMMARY_TEXT')) {
    const { length } = answers.shortSummary;
    if (length === 0) {
      about(
        'short-summary',
        'Short summary',
        'ERROR',
        'Write the short summary',
      );
    } else if (length > SHORT_SUMMARY_MAXIMUM) {
      about(
        'short-summary',
        'Short summary',
        'ERROR',
        `${length} characters. The journal takes ${SHORT_SUMMARY_MAXIMUM}, spaces included.`,
      );
    } else if (/^\s*(?:[-*•]|\d+[.)])\s/m.test(answers.shortSummary)) {
      about(
        'short-summary',
        'Short summary',
        'WARNING',
        'The journal asks for a paragraph without lists',
      );
    } else {
      about(
        'short-summary',
        'Short summary',
        'READY',
        `${length} of ${SHORT_SUMMARY_MAXIMUM} characters`,
      );
    }
  }
  if (stage.files.includes('KEY_FIGURE')) {
    const isChosen =
      answers.keyFigure.startsWith('data:image/') ||
      packageFigures(bundle).some(
        ({ id, refKey }) =>
          answers.keyFigure.length > 0 &&
          (id === answers.keyFigure || refKey === answers.keyFigure),
      );
    const isOff = bundle.paperText.switchedOffParts.some(
      ({ objectName, id, key }) =>
        objectName === 'figure' &&
        (id === answers.keyFigure || key === answers.keyFigure),
    );
    about(
      'key-figure',
      'Key figure',
      isChosen ? 'READY' : 'ERROR',
      isChosen
        ? 'Chosen'
        : isOff
          ? 'The chosen figure is switched off. Choose another one or switch it on under Optional parts.'
          : 'Choose a figure of the paper or upload a picture',
    );
  }
  if (definition.aiPolicy !== undefined) {
    const { where } = definition.aiPolicy;
    const label = 'Use of AI tools';
    if (answers.aiUse === null) {
      about('ai-use', label, 'WARNING', 'Say whether AI tools were used');
    } else if (answers.aiUse === 'DECLARED') {
      const plain = (text: string) => text.replace(/\s+/g, ' ').trim();
      const isInPaper =
        answers.aiDeclaration.length > 0 &&
        sections.some(
          (section) =>
            section.includeInExport !== false &&
            plain(printedSectionText(section)).includes(
              plain(answers.aiDeclaration),
            ),
        );
      about(
        'ai-use',
        label,
        isInPaper ? 'READY' : 'ERROR',
        answers.aiDeclaration.length === 0
          ? 'Write the declaration: the tool, what for, and how much'
          : isInPaper
            ? 'The declaration is in the paper'
            : `The declaration is not in the paper yet. It belongs in ${where}.`,
      );
    } else {
      about('ai-use', label, 'READY', 'Nothing to declare');
    }
  }
  return checks;
};

const figureChecks = ({
  bundle,
  definition,
  stage,
}: PackageCheckInput): SubmissionCheck[] => {
  const isFinal = stage.files.includes('FIGURES_ZIP');
  const { figureMinimumWidthMm, figureMinimumDotsPerInch } = definition.limits;
  return packageFigures(bundle).flatMap((figure): SubmissionCheck[] => {
    const about = (
      name: string,
      severity: SubmissionCheck['severity'],
      detail: string,
    ): SubmissionCheck => ({
      id: `figure-${name}-${figure.id}`,
      label: figure.label,
      detail,
      severity,
      target: 'figures',
    });
    // A journal takes a poor figure for review and not for print.
    const rule = isFinal ? 'ERROR' : 'WARNING';
    if (isHttpUrl(figure.imageUrl)) {
      return [
        about(
          'link',
          'ERROR',
          'The picture is a link to a website. Upload the file itself.',
        ),
      ];
    }
    const checks: SubmissionCheck[] = [];
    const widthMm = figurePrintWidthMm(figure, bundle.style);
    const isChart =
      isNonEmptyString(figure.diagramSource) &&
      isGraphKitSource(figure.diagramSource);
    if (
      isChart &&
      isNonEmptyString(figure.imageSvg) &&
      widthMm !== null &&
      figureMinimumWidthMm !== undefined &&
      widthMm < figureMinimumWidthMm
    ) {
      checks.push(
        about(
          'width',
          rule,
          `${Math.round(widthMm)} mm wide. The journal asks for at least ${figureMinimumWidthMm} mm.`,
        ),
      );
    }
    const stored = isNonEmptyString(figure.imageSvg)
      ? null
      : dataUrlBytes(figure.imageUrl ?? '');
    const pixels = stored === null ? null : bitmapPixelSize(stored.bytes);
    if (pixels === null || figureMinimumDotsPerInch === undefined)
      return checks;
    const needed = Math.ceil(
      ((figureMinimumWidthMm ?? 0) / MILLIMETRES_PER_INCH) *
        figureMinimumDotsPerInch,
    );
    const dotsPerInch =
      widthMm === null
        ? Infinity
        : pixels.width / (widthMm / MILLIMETRES_PER_INCH);
    if (pixels.width < needed) {
      checks.push(
        about(
          'pixels',
          rule,
          `${pixels.width} pixels wide. At least ${needed} are needed for ${figureMinimumDotsPerInch} dpi at the smallest width the journal takes.`,
        ),
      );
    } else if (Math.round(dotsPerInch) < figureMinimumDotsPerInch) {
      checks.push(
        about(
          'dpi',
          'WARNING',
          `${Math.round(dotsPerInch)} dpi if it is printed ${Math.round(widthMm ?? 0)} mm wide. The journal asks for ${figureMinimumDotsPerInch} dpi.`,
        ),
      );
    }
    return checks;
  });
};

export const toReadiness = (checks: SubmissionCheck[]): SubmissionReadiness => {
  const count = (severity: SubmissionCheck['severity']) =>
    checks.filter((check) => check.severity === severity).length;
  const errorCount = count('ERROR');
  return {
    checks,
    errorCount,
    warningCount: count('WARNING'),
    readyCount: count('READY'),
    ready: errorCount === 0,
  };
};

export const checkJournalPackage = (
  stored: PackageCheckInput,
): SubmissionReadiness => {
  const input = {
    ...stored,
    manuscript: printPackageManuscript(stored.manuscript, stored.bundle),
  };
  return toReadiness([
    // Which also says what is wrong with the numbers in these texts.
    ...validateSubmission(
      input.bundle,
      {
        ...stored.materials,
        competingInterests: stored.manuscript.competingInterests,
        submissionExtras: stored.manuscript.submissionExtras,
      },
      input.figureChecks,
    ).checks.filter(({ id }) => !SUPERSEDED.has(id)),
    ...authorChecks(input),
    ...statementChecks(input),
    ...assetChecks(input),
    ...answerChecks(input),
    ...placeholderChecks(input),
    ...figureChecks(input),
    ...textChecks(input),
  ]);
};
