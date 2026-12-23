import {
  PORTABLE_MANUSCRIPT_FORMAT,
  PORTABLE_MANUSCRIPT_VERSION,
  type PortableResearchPaperManifest,
} from '@/local-db/research/manuscript/manuscriptPortableManifest';
import {
  parseMarkdownDocument,
  type ImportedDocument,
  type ImportedSectionDraft,
} from '@/local-db/research/manuscript/manuscriptDocImport';
import { prepareManuscriptImport } from '@/local-db/research/manuscript/manuscriptImportPrepare';

const section = (
  sectionType: string,
  name: string,
  content: string,
  orderIndex: number,
): ImportedSectionDraft => ({
  name,
  sectionType,
  placement:
    sectionType === 'TITLE_PAGE'
      ? 'FRONT_MATTER'
      : sectionType === 'REFERENCES'
        ? 'BACK_MATTER'
        : 'MAIN',
  content,
  orderIndex,
  level: 1,
  wordCount: content.split(/\s+/).filter(Boolean).length,
  includeInExport: true,
});

describe('prepareManuscriptImport', () => {
  it('keeps review-step edits to section type and placement', () => {
    // The wizard's review step edits the drafts in place (e.g. moving a
    // mis-classified "Consent for Publication" to ethics back matter); the
    // extraction/citation passes must not re-classify or drop those edits.
    const document: ImportedDocument = {
      sections: [
        section('INTRODUCTION', 'Introduction', 'Body.', 0),
        {
          ...section('OTHER', 'Consent for Publication', 'All consented.', 1),
          sectionType: 'ETHICS',
          placement: 'BACK_MATTER',
        },
      ],
    };

    const prepared = prepareManuscriptImport(document, true);

    expect(prepared.sections[1]).toMatchObject({
      name: 'Consent for Publication',
      sectionType: 'ETHICS',
      placement: 'BACK_MATTER',
    });
  });

  it('links the citations of tables and captions', () => {
    const prepared = prepareManuscriptImport(
      {
        sections: [
          section(
            'RESULTS',
            'Results',
            [
              'As before (Lee and Roe, 2015).',
              '',
              'Table 1. Models, after Poe (2003).',
              '',
              '| Model | Source |',
              '| --- | --- |',
              '| Clumps | (Kim et al., 1984; Lee and Roe, 2015) |',
            ].join('\n'),
            0,
          ),
          section(
            'REFERENCES',
            'References',
            [
              'Kim, K.: Clouds, J. Atmos. Sci., 3, 1–9, 1984.',
              'Lee, L. and Roe, B.: Dust, J. Aerosol Sci., 8, 1–9, 2015.',
              'Poe, P.: Soot, J. Aerosol Sci., 2, 1–9, 2003.',
            ].join('\n'),
            1,
          ),
        ],
      },
      true,
    );

    expect(prepared.figures).toEqual([
      expect.objectContaining({
        caption: 'Models, after Poe [-@poe2003].',
        tableData: expect.stringContaining('[@kim1984; @lee2015]'),
      }),
    ]);
    expect(prepared.linkedCount).toBe(4);
  });

  it('demotes an imported title page when author metadata was extracted', () => {
    const document: ImportedDocument = {
      authorLine: 'Alice Example; Bob Example',
      sections: [
        section(
          'TITLE_PAGE',
          'Title page',
          'Alice Example; Bob Example\nExample Institute',
          0,
        ),
        section('INTRODUCTION', 'Introduction', 'Body.', 1),
      ],
    };

    const prepared = prepareManuscriptImport(document, false);

    expect(prepared.sections[0]).toMatchObject({
      sectionType: 'TITLE_PAGE',
      includeInExport: false,
    });
    expect(prepared.sections[1].includeInExport).toBe(true);
  });

  it('demotes journal-instructions references with no parsed references', () => {
    const document: ImportedDocument = {
      sections: [
        section('INTRODUCTION', 'Introduction', 'Body.', 0),
        section(
          'REFERENCES',
          'References — see the journal submission instructions',
          '',
          1,
        ),
      ],
    };

    const prepared = prepareManuscriptImport(document, true);

    expect(prepared.references).toHaveLength(0);
    expect(prepared.sections[1]).toMatchObject({
      sectionType: 'REFERENCES',
      includeInExport: false,
    });
  });

  it('deduplicates existing references and rewrites imported citation keys', () => {
    const document = parseMarkdownDocument(
      [
        '## Introduction',
        'Ventilation helps [1].',
        '## References',
        '1. Mendell, M. J. Classroom ventilation. Indoor Air 2013, 23, 515-528. doi:10.1111/ina.12042',
      ].join('\n'),
    );

    const prepared = prepareManuscriptImport(document, true, {
      existingReferences: [
        {
          id: 'existing-reference',
          name: 'Classroom ventilation',
          citationKey: 'saved-mendell',
          doi: '10.1111/ina.12042',
          year: 2013,
        },
      ],
    });

    expect(prepared.references).toHaveLength(0);
    expect(prepared.sections[0].content).toContain('[@saved-mendell]');
    expect(prepared.sections[0].content).not.toContain('[@mendell2013]');
  });

  it('reserves existing figure keys before linking imported asset references', () => {
    const document = parseMarkdownDocument(
      [
        '## Results',
        'See Figure 1 for the result.',
        '![Plot](data:image/png;base64,AAAA)',
        'Figure 1. Imported result.',
      ].join('\n'),
    );

    const prepared = prepareManuscriptImport(document, false, {
      existingFigureRefKeys: ['imported-figure-1'],
    });

    expect(prepared.figures).toMatchObject([
      { refKey: 'imported-figure-1-2', sourceLabel: '1' },
    ]);
    expect(prepared.sections[0].content).toContain(
      '[[asset:imported-figure-1-2]]',
    );
    expect(prepared.sections[0].content).toContain('[#imported-figure-1-2]');
  });

  it('passes portable sections and records through the portable preparation path', () => {
    const portablePackage: PortableResearchPaperManifest = {
      format: PORTABLE_MANUSCRIPT_FORMAT,
      schemaVersion: PORTABLE_MANUSCRIPT_VERSION,
      exportedAt: '2026-01-01T00:00:00.000Z',
      metadata: { title: 'Portable paper' },
      contributors: { affiliations: [], authors: [] },
      sections: [
        {
          key: 'section-1',
          name: 'Results',
          sectionType: 'RESULTS',
          placement: 'MAIN',
          content: 'Portable result.',
          status: 'DRAFTING',
          orderIndex: 0,
          wordCount: 2,
          includeInExport: true,
        },
      ],
      figures: [
        {
          key: 'figure-1',
          name: 'Portable figure',
          refKey: 'portable-figure',
          caption: 'Portable caption.',
          assetKind: 'FIGURE',
          placement: 'MAIN',
          imageSource: 'NONE',
          orderIndex: 0,
          sectionKey: 'section-1',
        },
      ],
      references: [
        {
          key: 'reference-1',
          name: 'Portable reference',
          citationKey: 'portable2026',
          cslType: 'ARTICLE_JOURNAL',
        },
      ],
      exportStyle: {},
      submissionMaterials: {},
    };
    const sections = [section('RESULTS', 'Edited results', 'Edited.', 0)];
    const document: ImportedDocument = {
      title: 'Portable paper',
      sections,
      portablePackage,
    };

    const prepared = prepareManuscriptImport(document, false);

    expect(prepared).toMatchObject({
      portable: true,
      sections,
      references: [{ citationKey: 'portable2026' }],
      figures: [
        {
          refKey: 'portable-figure',
          sectionOrderIndex: 0,
        },
      ],
    });
  });

  it('keeps an incoming paper pointing at its own figures and references when keys clash', () => {
    const portableFigure = (refKey: string, caption: string) => ({
      key: refKey,
      name: refKey,
      refKey,
      caption,
      assetKind: 'FIGURE',
      placement: 'MAIN',
      imageSource: 'NONE',
      orderIndex: 0,
    });
    const portablePackage: PortableResearchPaperManifest = {
      format: PORTABLE_MANUSCRIPT_FORMAT,
      schemaVersion: PORTABLE_MANUSCRIPT_VERSION,
      exportedAt: '2026-01-01T00:00:00.000Z',
      metadata: { title: 'Portable paper' },
      contributors: { affiliations: [], authors: [] },
      sections: [],
      figures: [
        portableFigure('fig-a', 'First.'),
        {
          ...portableFigure('fig-b', 'As in [#fig-a], after [@old2020].'),
          tableData: '| [#fig-a] |\n| --- |\n| [@old2020] |',
        },
      ],
      references: [
        {
          key: 'reference-1',
          name: 'A study',
          citationKey: 'old2020',
          cslType: 'ARTICLE_JOURNAL',
          doi: '10.1/abc',
        },
      ],
      exportStyle: {},
      submissionMaterials: {},
    };

    const prepared = prepareManuscriptImport(
      {
        title: 'Portable paper',
        sections: [section('RESULTS', 'Results', 'See [#fig-a].', 0)],
        portablePackage,
      },
      false,
      {
        existingFigureRefKeys: ['fig-a'],
        existingReferences: [
          {
            id: 'mine',
            name: 'A study',
            citationKey: 'mine2020',
            doi: '10.1/abc',
          },
        ],
      },
    );

    expect(prepared.sections[0].content).toBe('See [#fig-a-2].');
    expect(prepared.figures[1]).toMatchObject({
      refKey: 'fig-b',
      caption: 'As in [#fig-a-2], after [@mine2020].',
      tableData: '| [#fig-a-2] |\n| --- |\n| [@mine2020] |',
    });
  });
});
