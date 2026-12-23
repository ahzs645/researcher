import { type DataSource } from 'twenty-shared/data-source';

import { type SaveConflict } from '@/local-db/data-source/saveConflicts';

export const canKeepBothVersions = ({
  kind,
  objectName,
  fields,
}: SaveConflict): boolean =>
  kind === 'CHANGED' &&
  objectName === 'manuscriptSection' &&
  fields.some(
    ({ name, theirs }) =>
      name === 'content' &&
      typeof theirs === 'string' &&
      theirs.trim().length > 0,
  );

// Puts the other tab's text in a section of its own, left out of exports, so
// it can be compared and merged later.
export const keepOtherSectionVersion = async (
  dataSource: Pick<DataSource, 'createOne'>,
  { record }: SaveConflict,
): Promise<string> => {
  const {
    id: _id,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    deletedAt: _deletedAt,
    position: _position,
    ...section
  } = record;
  const name = `${typeof section.name === 'string' && section.name.length > 0 ? section.name : 'Section'} (other version)`;
  await dataSource.createOne(
    'manuscriptSection',
    {
      ...section,
      name,
      includeInExport: false,
      // Right after the section it belongs to.
      ...(typeof section.orderIndex === 'number'
        ? { orderIndex: section.orderIndex + 0.5 }
        : {}),
    },
    {},
  );
  return name;
};
