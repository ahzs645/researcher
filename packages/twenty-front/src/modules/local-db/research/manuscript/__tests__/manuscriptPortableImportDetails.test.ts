import { type ImportedDocument } from '@/local-db/research/manuscript/manuscriptDocImport';
import { prepareManuscriptImport } from '@/local-db/research/manuscript/manuscriptImportPrepare';
import {
  portableImageSource,
  portableManuscriptRecordUpdate,
} from '@/local-db/research/manuscript/manuscriptPortableImport';
import { buildPortableResearchPaperManifest } from '@/local-db/research/manuscript/manuscriptPortableManifest';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

const manifest = buildPortableResearchPaperManifest(
  {
    manuscript: { title: 'Dust' },
    sections: [{ id: 's1', name: 'Results', content: 'See [#map].' }],
    figures: [
      {
        id: 'f1',
        refKey: 'map',
        caption: 'Compare [#fit].',
        imageSource: 'DATASET',
        imageUrl: PNG,
        datasetId: 'd1',
      },
      {
        id: 'f2',
        refKey: 'fit',
        caption: 'Fit of [#map].',
        assetKind: 'TABLE',
        tableData: '| [#fig:map] |\n| --- |\n| [[asset:map]] |',
      },
    ],
    references: [],
  },
  { figureStyle: '{"fontSize":9}' },
  { submissionExtras: '{"amt":{"DATA":"yes"}}' },
);

const document: ImportedDocument = {
  sections: manifest.sections,
  portablePackage: manifest,
};

describe('importing the ZIP of a paper into another one', () => {
  it('renames clashing figure keys in the text, captions and tables', () => {
    const prepared = prepareManuscriptImport(document, true, {
      existingFigureRefKeys: ['map'],
    });
    expect(prepared.sections[0].content).toBe('See [#map-2].');
    expect(prepared.figures.map(({ refKey }) => refKey)).toEqual([
      'map-2',
      'fit',
    ]);
    expect(prepared.figures[1]).toMatchObject({
      caption: 'Fit of [#map-2].',
      tableData: '| [#map-2] |\n| --- |\n| [[asset:map-2]] |',
    });
    expect(prepared.figures[0].caption).toBe('Compare [#fit].');
  });

  it('keeps how an image was made', () => {
    expect(prepareManuscriptImport(document, true).figures[0]).toMatchObject({
      imageSource: 'DATASET',
    });
    expect(portableImageSource({ imageUrl: PNG })).toBe('UPLOAD');
    expect(portableImageSource({ diagramSource: 'graph TD' })).toBe('DIAGRAM');
    expect(portableImageSource({ imageSource: 'NONE', imageUrl: PNG })).toBe(
      'UPLOAD',
    );
    expect(portableImageSource({ imageSource: 'else' })).toBe('NONE');
  });

  it('keeps the submission tracking and the shared chart style', () => {
    const update = portableManuscriptRecordUpdate(manifest);
    expect(update.submissionExtras).toBe('{"amt":{"DATA":"yes"}}');
    expect(JSON.parse(update.exportStyleOverrides ?? '{}')).toEqual({
      figureStyle: '{"fontSize":9}',
    });
  });
});
