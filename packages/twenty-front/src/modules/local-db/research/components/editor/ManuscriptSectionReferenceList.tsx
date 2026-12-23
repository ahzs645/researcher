import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { useManuscriptEditorContext } from '@/local-db/research/components/editor/ManuscriptEditorContext';
import {
  StyledPickerItem,
  StyledPickerItemMeta,
} from '@/local-db/research/components/editor/manuscriptPickerStyles';
import {
  SECTION_REFERENCE_PREFIX,
  type SectionReferenceTarget,
} from '@/local-db/research/manuscript/manuscriptSectionReferences';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';

type ManuscriptSectionReferenceListProps = {
  onSelect: (refKey: string) => void;
};

const StyledGroup = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
`;

export const ManuscriptSectionReferenceList = ({
  onSelect,
}: ManuscriptSectionReferenceListProps) => {
  const { sectionReferences } = useManuscriptEditorContext();
  const { updateOneRecord } = useUpdateOneRecord();

  const select = (target: SectionReferenceTarget) => {
    // The section keeps its key from here on, so that the reference still
    // finds it under another title.
    if (!target.isInsideSection && !target.hasOwnKey) {
      void updateOneRecord({
        objectNameSingular: 'manuscriptSection',
        idToUpdate: target.sectionId,
        updateOneRecordInput: { refKey: target.key },
      });
    }
    onSelect(`${SECTION_REFERENCE_PREFIX}${target.key}`);
  };

  return (
    <>
      <StyledGroup>Sections</StyledGroup>
      {sectionReferences.targets
        .filter(({ key }) => key.length > 0)
        .map((target) => (
          <StyledPickerItem
            key={`${target.sectionId}-${target.key}`}
            onClick={() => select(target)}
          >
            {sectionReferences.label(target, false)}
            <StyledPickerItemMeta>{target.heading}</StyledPickerItemMeta>
          </StyledPickerItem>
        ))}
    </>
  );
};
