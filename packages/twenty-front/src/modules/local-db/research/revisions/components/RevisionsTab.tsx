import { type ManuscriptRecord } from '@/local-db/research/components/composer/manuscriptComposerData';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import { usePaperVersions } from '@/local-db/research/revisions/hooks/usePaperVersions';
import { useSubmissionRounds } from '@/local-db/research/revisions/hooks/useSubmissionRounds';
import { describeFile } from '@/local-db/research/revisions/submissionRounds';
import { submissionAuthors } from '@/local-db/research/submission/contributorDetails';

import { MarkedPaperCard } from './MarkedPaperCard';
import { ReviewsCard } from './ReviewsCard';
import { SubmissionRoundsCard } from './SubmissionRoundsCard';

type RevisionsTabProps = {
  manuscript: ManuscriptRecord;
  journalName: string;
  style: JournalStyle;
};

export const RevisionsTab = ({
  manuscript,
  journalName,
  style,
}: RevisionsTabProps) => {
  const versions = usePaperVersions(manuscript.id);
  const submissions = useSubmissionRounds(manuscript.id);
  const { rounds, addFiles } = submissions;
  const lastRound = rounds.at(-1);
  // The last one whose version is still here to compare with.
  const sentVersionId =
    rounds.findLast(({ savePointId }) =>
      versions.savePoints.some(({ id }) => id === savePointId),
    )?.savePointId ?? '';

  return (
    <>
      <SubmissionRoundsCard
        journalName={journalName}
        rounds={submissions}
        versions={versions}
      />
      <MarkedPaperCard
        style={style}
        versions={versions}
        initialVersionId={sentVersionId}
        onKeepFiles={
          lastRound === undefined
            ? undefined
            : async (files) =>
                addFiles(
                  lastRound,
                  await Promise.all(
                    files.map(({ name, bytes }) => describeFile(name, bytes)),
                  ),
                )
        }
      />
      <ReviewsCard
        manuscriptId={manuscript.id}
        title={manuscript.name ?? 'Untitled manuscript'}
        authors={submissionAuthors(manuscript)
          .map(({ name }) => name)
          .join(', ')}
        style={style}
        rounds={rounds}
        versions={versions}
      />
    </>
  );
};
