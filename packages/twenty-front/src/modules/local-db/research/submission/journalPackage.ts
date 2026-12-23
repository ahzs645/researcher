import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';

import { COPERNICUS_PACKAGE } from './copernicusPackage';
import {
  type JournalPackageDefinition,
  parseJournalPackageDefinition,
} from './journalPackageDefinition';

// The packages that come with the app, by journal profile. A template names one
// rather than holding a copy, so a corrected rule reaches papers that were set
// to the journal before.
const BUILT_IN_PACKAGES = new Map<string, JournalPackageDefinition>([
  ['copernicus-publications', COPERNICUS_PACKAGE],
]);

// `submissionPackage` holds the name of a built-in package or a definition of
// its own. An empty one goes by the profile: templates made before packages
// existed have the field empty. Any other word, such as “general”, gives the
// general package.
export const journalPackageOf = ({
  submissionPackage,
  profileKey,
}: Pick<
  JournalStyle,
  'submissionPackage' | 'profileKey'
>): JournalPackageDefinition | null => {
  const chosen = submissionPackage?.trim() || profileKey?.trim() || '';
  return BUILT_IN_PACKAGES.get(chosen) ?? parseJournalPackageDefinition(chosen);
};
