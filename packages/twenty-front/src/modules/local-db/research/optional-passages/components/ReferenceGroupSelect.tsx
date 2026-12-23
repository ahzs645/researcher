import { OptionalGroupSelect } from '@/local-db/research/optional-passages/components/OptionalGroupSelect';
import { type ReferenceLike } from '@/local-db/research/manuscript/manuscriptTypes';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

// Puts a reference in an optional group, so it leaves the list with the text
// that cites it.
export const ReferenceGroupSelect = ({
  reference,
}: {
  reference: ReferenceLike;
}) => {
  const { updateOneRecord } = useUpdateOneRecord();
  const { enqueueErrorSnackBar } = useSnackBar();
  return (
    <OptionalGroupSelect
      label="Printed"
      value={reference.optionalGroup}
      onChange={(optionalGroup) =>
        void updateOneRecord({
          objectNameSingular: 'reference',
          idToUpdate: reference.id,
          updateOneRecordInput: { optionalGroup },
        }).catch(() =>
          enqueueErrorSnackBar({ message: 'Could not save the reference' }),
        )
      }
    />
  );
};
