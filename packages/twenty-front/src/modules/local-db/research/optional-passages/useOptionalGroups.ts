import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { usePaperDataChange } from '@/local-db/research/linked-data/hooks/usePaperDataChange';
import { withGroupSwitched } from '@/local-db/research/optional-passages/describeOptionalGroups';
import {
  groupKeyFromName,
  type OptionalGroup,
  parseOptionalGroups,
  serializeOptionalGroups,
} from '@/local-db/research/optional-passages/optionalGroups';

export const useOptionalGroups = () => {
  const { groups } = usePaperData();
  const { isAvailable, updateField } = usePaperDataChange();

  const change = (update: (stored: OptionalGroup[]) => OptionalGroup[]) =>
    updateField('optionalGroups', (stored) =>
      serializeOptionalGroups(update(parseOptionalGroups(stored))),
    );

  // Answers the key of the group, an existing one when the name says the same.
  // A new one is on, so making a part optional changes nothing in print.
  const addGroup = async (
    name: string,
    key = groupKeyFromName(name),
  ): Promise<string | null> => {
    if (key === '') return null;
    const isStored = await change((stored) =>
      stored.some((group) => group.key === key)
        ? stored
        : [...stored, { key, name: name.trim() || key, isOn: true }],
    );
    return isStored ? key : null;
  };

  return {
    groups,
    isAvailable,
    addGroup,
    renameGroup: (key: string, name: string) =>
      change((stored) =>
        stored.map((group) => (group.key === key ? { ...group, name } : group)),
      ),
    removeGroup: (key: string) =>
      change((stored) => stored.filter((group) => group.key !== key)),
    switchGroup: (key: string, isOn: boolean) =>
      updateField('optionalGroups', (stored) =>
        withGroupSwitched(stored, key, isOn),
      ),
  };
};
