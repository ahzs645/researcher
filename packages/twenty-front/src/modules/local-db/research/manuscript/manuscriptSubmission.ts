import { isNonEmptyString } from '@sniptt/guards';
import { isDefined } from 'twenty-shared/utils';

import { printSubmissionMaterials } from '@/local-db/research/paper-text/printSubmissionMaterials';
import { type PaperTextProblem } from '@/local-db/research/paper-text/paperTextTypes';

import { createReferencePrinter } from './printPaperReferences';
import {
  countWords,
  manuscriptSectionsForExport,
  type ManuscriptBundle,
} from './manuscriptAssembly';
import { isImageDataUrl } from './manuscriptImages';
import {
  citationFormattingReady,
  describeCitationProvenance,
  initialCitationProvenance,
  requestedCitationStyleId,
} from './manuscriptCitationProvenance';
import { resolveSubmissionRequirementItems } from './manuscriptSubmissionRequirements';

export type SubmissionMaterials = {
  coverLetter?: string | null;
  highlights?: string | null;
  competingInterests?: string | null;
  suggestedReviewers?: string | null;
  submissionExtras?: string | null;
};

export type SubmissionCheckSeverity = 'ERROR' | 'WARNING' | 'READY';

export type SubmissionCheckTarget =
  | 'write'
  | 'titlePage'
  | 'figures'
  | 'references'
  | 'submission'
  | 'data'
  | 'optional'
  | 'export';

export type SubmissionCheck = {
  id: string;
  label: string;
  detail: string;
  severity: SubmissionCheckSeverity;
  target?: SubmissionCheckTarget;
  // The section to open, where the fix is in one.
  sectionId?: string;
};

export type SubmissionReadiness = {
  checks: SubmissionCheck[];
  errorCount: number;
  warningCount: number;
  readyCount: number;
  ready: boolean;
};

const materialByArtifact = (
  materials: SubmissionMaterials,
  artifact: string,
): string | null | undefined => {
  switch (artifact) {
    case 'COVER_LETTER':
      return materials.coverLetter;
    case 'HIGHLIGHTS':
      return materials.highlights;
    case 'COMPETING_INTERESTS':
      return materials.competingInterests;
    case 'SUGGESTED_REVIEWERS':
      return materials.suggestedReviewers;
    default:
      return undefined;
  }
};

const artifactLabel = (artifact: string): string => {
  switch (artifact) {
    case 'COVER_LETTER':
      return 'Cover letter';
    case 'HIGHLIGHTS':
      return 'Highlights';
    case 'COMPETING_INTERESTS':
      return 'Competing-interests declaration';
    case 'SUGGESTED_REVIEWERS':
      return 'Suggested reviewers';
    case 'SEPARATE_FIGURES':
      return 'Separate figure files';
    default:
      return artifact;
  }
};

const checkRange = ({
  id,
  label,
  value,
  minimum,
  maximum,
  unit,
}: {
  id: string;
  label: string;
  value: number;
  minimum?: number | null;
  maximum?: number | null;
  unit: string;
}): SubmissionCheck => {
  if (isDefined(minimum) && minimum > 0 && value < minimum) {
    return {
      id,
      label,
      detail: `${value} ${unit}; minimum ${minimum}`,
      severity: 'ERROR',
    };
  }
  if (isDefined(maximum) && maximum > 0 && value > maximum) {
    return {
      id,
      label,
      detail: `${value} ${unit}; maximum ${maximum}`,
      severity: 'ERROR',
    };
  }
  const expected = [
    isDefined(minimum) && minimum > 0 ? `min ${minimum}` : '',
    isDefined(maximum) && maximum > 0 ? `max ${maximum}` : '',
  ]
    .filter((part) => part.length > 0)
    .join(', ');
  return {
    id,
    label,
    detail: `${value} ${unit}${expected.length > 0 ? ` · ${expected}` : ''}`,
    severity: 'READY',
  };
};

// Section titles, and headings the author typed inside a section: several
// journals' closing statements often sit under one "Declarations" section.
const headingNames = (bundle: ManuscriptBundle): string[] =>
  bundle.nodes.flatMap((node) =>
    node.kind === 'heading'
      ? [node.text.toLowerCase()]
      : node.kind === 'prose'
        ? [...node.markdown.matchAll(/^#{1,6}[ \t]+(.+)$/gm)].map((match) =>
            match[1].toLowerCase(),
          )
        : [],
  );

const COPERNICUS_PROFILE_KEY = 'copernicus-publications';

type DeclarationCheck = {
  id: string;
  label: string;
  patterns: string[];
  sectionType?: string;
  missing?: string;
};

// The closing statements most journals ask for. Copernicus names them its own
// way and requires two more, so its wording is used for its journals.
const declarationChecks = (isCopernicus: boolean): DeclarationCheck[] => [
  {
    id: 'funding',
    label: isCopernicus ? 'Financial support' : 'Funding',
    patterns: ['funding', 'financial support', 'financial disclosure'],
    sectionType: 'FUNDING',
    missing: isCopernicus
      ? 'Add a "Financial support" section with the funders and grant numbers'
      : undefined,
  },
  {
    id: 'competing-section',
    label: 'Competing interests',
    patterns: [
      'competing interest',
      'conflict of interest',
      'conflicts of interest',
      'declaration of interest',
    ],
    sectionType: 'CONFLICTS',
    missing: isCopernicus
      ? 'Add a "Competing interests" section. With none to report, the journal asks for: "The authors declare that they have no conflict of interest."'
      : undefined,
  },
  {
    id: 'data-availability',
    label: 'Data availability',
    patterns: ['data availability', 'availability of data'],
    sectionType: 'DATA_AVAILABILITY',
  },
  ...(isCopernicus
    ? [
        {
          id: 'author-contribution',
          label: 'Author contribution',
          patterns: ['author contribution', 'authors contribution', 'credit'],
          sectionType: 'AUTHOR_CONTRIBUTIONS',
          missing:
            'Add an "Author contribution" section before the acknowledgements that says what each author did',
        },
      ]
    : []),
];

const CODE_MENTION =
  /\b(?:source code|(?:python|matlab|r|analysis|processing) (?:code|scripts?|packages?)|software|github|gitlab|jupyter)\b/i;

const uncitedReferencesCheck = (
  bundle: ManuscriptBundle,
): SubmissionCheck[] => {
  const keys = bundle.uncitedReferenceKeys;
  if (keys.length === 0) return [];
  const named = `${keys.slice(0, 5).join(', ')}${
    keys.length > 5 ? ` and ${keys.length - 5} more` : ''
  }`;
  const printed = bundle.printedReferenceKeys.includes(keys[0]);
  const nothingCited = keys.length >= bundle.sourceInput.references.length;
  return [
    {
      id: 'uncited-references',
      label: 'References the text never cites',
      detail: nothingCited
        ? `No citation in the text is linked to a reference yet, so all ${keys.length} will be printed`
        : printed
          ? `${keys.length} will be printed because the export format asks for it: ${named}`
          : `${keys.length} will not be printed: ${named}. Cite them, delete them, or choose to print them under Citations in the export settings`,
      severity: 'WARNING',
      target: 'references',
    },
  ];
};

const PAPER_TEXT_CHECK_LABELS: Record<PaperTextProblem['target'], string> = {
  write: 'Optional passage',
  figures: 'Figure',
  references: 'Reference',
  data: 'Number or linked chart',
  optional: 'Optional group',
};

const bundleWarningCheck = (
  warning: string,
  index: number,
  paperTextProblems: PaperTextProblem[],
): SubmissionCheck => {
  const problem = paperTextProblems.find(({ message }) => message === warning);
  if (problem !== undefined) {
    return {
      id: `bundle-warning-${index}`,
      label: PAPER_TEXT_CHECK_LABELS[problem.target],
      detail: warning,
      severity: problem.severity,
      target: problem.target,
    };
  }
  const isCitation = warning.startsWith('Citation [@');
  const isUnknownCrossReference =
    warning.includes('references unknown asset [#') ||
    warning.includes('references unknown section [#');
  const isUnknownPlacement = warning.includes(
    'has an unknown asset placement [[asset:',
  );
  const isMissingEquation = warning.includes('has no equation body yet');
  const isMissingImage = warning.includes('has no image yet');
  const isDuplicatePlacement = warning.includes(
    'has more than one placement marker',
  );
  const isHardError =
    isCitation ||
    isUnknownCrossReference ||
    isUnknownPlacement ||
    isMissingEquation ||
    isMissingImage;
  const target: SubmissionCheckTarget = isCitation
    ? 'references'
    : isUnknownCrossReference || isUnknownPlacement
      ? 'write'
      : isMissingEquation || isMissingImage || isDuplicatePlacement
        ? 'figures'
        : 'export';

  return {
    id: `bundle-warning-${index}`,
    label: isCitation
      ? 'Unresolved citation'
      : isUnknownCrossReference
        ? 'Broken cross-reference'
        : isUnknownPlacement
          ? 'Broken asset placement'
          : isMissingEquation
            ? 'Empty equation'
            : isMissingImage
              ? 'Missing figure image'
              : isDuplicatePlacement
                ? 'Duplicate asset placement'
                : 'Formatting issue',
    detail: warning,
    severity: isHardError ? 'ERROR' : 'WARNING',
    target,
  };
};

export const validateSubmission = (
  bundle: ManuscriptBundle,
  materials: SubmissionMaterials,
  // From checkManuscriptFigures, which loads the chart code and so runs apart.
  figureChecks: SubmissionCheck[] = [],
): SubmissionReadiness => {
  const checks: SubmissionCheck[] = [];
  const printed = printSubmissionMaterials(
    materials,
    bundle.sourceInput.manuscript,
    bundle.paperText,
    bundle.style,
    createReferencePrinter(bundle),
  );
  materials = printed.materials;
  const abstractWords = countWords(bundle.metadata.abstract);
  const style = bundle.style;
  // A style override must not inherit a successful check for another request.
  const citationProvenance =
    bundle.citationProvenance.requestedStyleId ===
    requestedCitationStyleId(style.citationStyleId)
      ? bundle.citationProvenance
      : initialCitationProvenance(style.citationStyleId);
  checks.push({
    id: 'citation-style',
    label: 'Citation formatting',
    detail: describeCitationProvenance(citationProvenance),
    severity: citationFormattingReady(citationProvenance) ? 'READY' : 'ERROR',
    target: 'export',
  });
  const hasTitle =
    isNonEmptyString(bundle.metadata.title) &&
    !/^untitled manuscript$/i.test(bundle.metadata.title.trim());

  checks.push({
    id: 'title',
    label: 'Title',
    detail: hasTitle ? bundle.metadata.title : 'Add a manuscript title',
    severity: hasTitle ? 'READY' : 'ERROR',
    target: 'titlePage',
  });
  checks.push({
    id: 'authors',
    label: 'Authors',
    detail: isNonEmptyString(bundle.metadata.authors)
      ? bundle.metadata.authors
      : 'Add the ordered author line in Submission details',
    severity: isNonEmptyString(bundle.metadata.authors) ? 'READY' : 'ERROR',
    target: 'titlePage',
  });
  checks.push({
    ...checkRange({
      id: 'abstract',
      label: 'Abstract',
      value: abstractWords,
      minimum: style.abstractWordMinimum ?? 1,
      maximum: style.abstractWordLimit,
      unit: 'words',
    }),
    target: 'titlePage',
  });
  checks.push({
    ...checkRange({
      id: 'keywords',
      label: 'Keywords',
      value: bundle.metadata.keywords.length,
      minimum: style.keywordMinimum,
      maximum: style.keywordMaximum,
      unit: 'keywords',
    }),
    target: 'titlePage',
  });
  checks.push({
    id: 'references',
    label: 'Linked references',
    detail:
      bundle.stats.referenceCount > 0
        ? `${bundle.stats.referenceCount} reference records`
        : 'No structured references are connected',
    severity: bundle.stats.referenceCount > 0 ? 'READY' : 'WARNING',
    target: 'references',
  });

  checks.push(...uncitedReferencesCheck(bundle));

  checks.push(
    ...bundle.warnings.map((warning, index) =>
      bundleWarningCheck(warning, index, bundle.paperText?.problems ?? []),
    ),
    ...printed.problems.map((problem, index) => ({
      id: `material-${index}`,
      label: PAPER_TEXT_CHECK_LABELS[problem.target],
      detail: problem.message,
      severity: problem.severity,
      target: problem.target,
    })),
  );

  checks.push(...figureChecks);

  const headings = headingNames(bundle);
  const isCopernicus = style.profileKey === COPERNICUS_PROFILE_KEY;
  const sectionTypes = new Set(
    manuscriptSectionsForExport(bundle.sourceInput).map(
      (section) => section.sectionType,
    ),
  );
  for (const declaration of declarationChecks(isCopernicus)) {
    const present =
      sectionTypes.has(declaration.sectionType) ||
      declaration.patterns.some((pattern) =>
        headings.some((heading) => heading.includes(pattern)),
      );
    checks.push({
      id: declaration.id,
      label: declaration.label,
      detail: present
        ? 'Section included'
        : (declaration.missing ?? 'Add this declaration section'),
      severity: present ? 'READY' : 'WARNING',
      target: 'write',
    });
  }

  const codeMention = isCopernicus
    ? CODE_MENTION.exec(
        bundle.nodes
          .map((node) => (node.kind === 'prose' ? node.markdown : ''))
          .join('\n'),
      )?.[0]
    : undefined;
  if (codeMention !== undefined) {
    const present = headings.some((heading) =>
      /\bcode\b.*\bavailability|availability\b.*\bcode\b/.test(heading),
    );
    checks.push({
      id: 'code-availability',
      label: 'Code availability',
      detail: present
        ? 'Section included'
        : `The text mentions "${codeMention}". Add a "Code availability" or "Code and data availability" section`,
      severity: present ? 'READY' : 'WARNING',
      target: 'write',
    });
  }

  // What the package actually ships: uploaded data-URL images, and charts and
  // diagrams, which are drawn as it is made. Tables, equations and caption-only
  // placeholders never become figure files.
  const packagedImageCount = bundle.numberedFigures.filter(
    (figure) =>
      figure.assetKind !== 'TABLE' &&
      (isImageDataUrl(figure.imageUrl) ||
        (!isNonEmptyString(figure.imageUrl) &&
          isNonEmptyString(figure.diagramSource))),
  ).length;

  for (const artifact of style.requiredArtifacts ?? []) {
    if (artifact === 'SEPARATE_FIGURES') {
      checks.push({
        id: `artifact-${artifact}`,
        label: artifactLabel(artifact),
        detail:
          packagedImageCount > 0
            ? `${packagedImageCount} figure(s) will be included in the package`
            : 'No figure images are connected',
        severity: packagedImageCount > 0 ? 'READY' : 'WARNING',
        target: 'figures',
      });
      continue;
    }
    const material = materialByArtifact(materials, artifact);
    checks.push({
      id: `artifact-${artifact}`,
      label: artifactLabel(artifact),
      detail: isNonEmptyString(material) ? 'Ready' : 'Required by this profile',
      severity: isNonEmptyString(material) ? 'READY' : 'ERROR',
      target: 'submission',
    });
  }

  if ((style.submissionRequirements ?? '').trim().length > 0) {
    const journalName =
      style.name?.trim() || bundle.metadata.journal || 'journal';
    const requirementItems = resolveSubmissionRequirementItems(
      {
        id: style.id?.trim() || style.profileKey?.trim() || journalName,
        profileKey: style.profileKey,
        submissionRequirements: style.submissionRequirements,
      },
      materials,
    );
    // Artifact keys already carry their own ERROR check when the profile
    // lists them as requiredArtifacts — reporting a second WARNING for the
    // same missing material reads as two different problems.
    const artifactCheckedKeys = new Set(style.requiredArtifacts ?? []);
    for (const item of requirementItems) {
      const maximum = item.definition.maxCharacters;
      if (item.filled && maximum !== undefined) {
        const length = item.value.trim().length;
        checks.push({
          id: `journal-requirement-${item.definition.key}`,
          label: item.definition.label,
          detail: `${length} of ${maximum} characters`,
          severity: length > maximum ? 'WARNING' : 'READY',
          target: 'submission',
        });
        continue;
      }
      if (!item.required || item.filled) continue;
      if (artifactCheckedKeys.has(item.definition.key)) continue;
      // Satisfied by the package contents rather than a free-text field.
      if (
        item.definition.key === 'SEPARATE_FIGURES' &&
        packagedImageCount > 0
      ) {
        continue;
      }
      checks.push({
        id: `journal-requirement-${item.definition.key}`,
        label: item.definition.label,
        detail: `Required by ${journalName}: ${item.definition.label}`,
        severity: 'WARNING',
        target: 'submission',
      });
    }
  }

  if (style.profileKey === 'elsevier-atmospheric-environment') {
    const highlights = (materials.highlights ?? '')
      .split('\n')
      .map((highlight) => highlight.replace(/^[-•]\s*/, '').trim())
      .filter((highlight) => highlight.length > 0);
    const lengthValid = highlights.every((highlight) => highlight.length <= 85);
    const countValid = highlights.length >= 3 && highlights.length <= 5;
    checks.push({
      id: 'atmenv-highlights-format',
      label: 'Highlight format',
      detail: `${highlights.length} lines · ${lengthValid ? 'all ≤85 characters' : 'one or more exceed 85 characters'}`,
      severity: countValid && lengthValid ? 'READY' : 'ERROR',
      target: 'submission',
    });
  }

  const errorCount = checks.filter(
    (check) => check.severity === 'ERROR',
  ).length;
  const warningCount = checks.filter(
    (check) => check.severity === 'WARNING',
  ).length;
  const readyCount = checks.filter(
    (check) => check.severity === 'READY',
  ).length;

  return {
    checks,
    errorCount,
    warningCount,
    readyCount,
    ready: errorCount === 0,
  };
};

export const buildSubmissionManifest = (
  bundle: ManuscriptBundle,
  readiness: SubmissionReadiness,
  submissionExtraFiles: string[] = [],
): string =>
  [
    bundle.metadata.title,
    `Target format: ${bundle.metadata.journal || 'Unspecified'}`,
    `Generated: ${new Date().toISOString()}`,
    '',
    'Readiness checks',
    ...readiness.checks.map(
      (check) => `[${check.severity}] ${check.label}: ${check.detail}`,
    ),
    ...(submissionExtraFiles.length > 0
      ? ['', 'Submission extras', ...submissionExtraFiles]
      : []),
    '',
    'Package contents are editable working files. Review every item in the journal submission portal before final submission.',
  ].join('\n');
