import { styled } from '@linaria/react';
import { type DragEvent, useRef, useState } from 'react';
import { IconUpload } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { type StoredReview } from '@/local-db/research/word-review/reviewStore';

import { WordReviewFileRow } from './WordReviewFileRow';

type WordReviewStartProps = {
  reviews: StoredReview[] | undefined;
  isReading: boolean;
  onFile: (file: File) => void;
  onOpen: (reviewId: string) => void;
  onRemove: (review: StoredReview) => void;
};

const DOCX_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const StyledStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
  min-width: 0;
`;

const StyledDrop = styled.div<{ isOver: boolean }>`
  align-items: center;
  background: ${({ isOver }) =>
    isOver
      ? themeCssVariables.background.transparent.blue
      : themeCssVariables.background.primary};
  border: 1px dashed
    ${({ isOver }) =>
      isOver
        ? themeCssVariables.color.blue
        : themeCssVariables.border.color.strong};
  border-radius: ${themeCssVariables.border.radius.md};
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-wrap: wrap;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[3]};
  padding: ${themeCssVariables.spacing[4]};

  & input {
    display: none;
  }
`;

const StyledSteps = styled.ol`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};
  line-height: 1.6;
  margin: 0;
  padding-left: ${themeCssVariables.spacing[5]};
`;

const StyledFiles = styled.ul`
  display: flex;
  flex-direction: column;
  list-style: none;
  margin: 0;
  padding: 0;
`;

export const WordReviewStart = ({
  reviews,
  isReading,
  onFile,
  onOpen,
  onRemove,
}: WordReviewStartProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOver, setIsOver] = useState(false);

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setIsOver(false);
    const [file] = event.dataTransfer.files;
    if (file !== undefined && !isReading) onFile(file);
  };

  return (
    <StyledStack>
      <StyledExportCard aria-labelledby="word-review-title">
        <StyledExportCardHeader>
          <StyledExportCardTitle id="word-review-title">
            Bring back a Word file
          </StyledExportCardTitle>
          <StyledExportCardDescription>
            See what a co-author changed or remarked in Word, and take each
            change into this paper or leave it.
          </StyledExportCardDescription>
        </StyledExportCardHeader>
        <StyledDrop
          isOver={isOver}
          onDragOver={(event) => {
            event.preventDefault();
            setIsOver(true);
          }}
          onDragLeave={() => setIsOver(false)}
          onDrop={handleDrop}
        >
          <Button
            title={isReading ? 'Reading the file…' : 'Choose a Word file'}
            Icon={IconUpload}
            variant="primary"
            accent="blue"
            size="medium"
            disabled={isReading}
            onClick={() => inputRef.current?.click()}
          />
          <span>or drop it here. Your paper does not change by this.</span>
          <input
            ref={inputRef}
            type="file"
            aria-label="Word file"
            accept={`.docx,${DOCX_TYPE}`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // So the same file can be chosen again.
              event.target.value = '';
              if (file !== undefined) onFile(file);
            }}
          />
        </StyledDrop>
        <StyledSteps>
          <li>Export the paper as Word under Export, and send that file.</li>
          <li>
            Your co-author writes comments and edits in it. Track Changes is
            best, but edits without it are found too.
          </li>
          <li>
            Bring the file back here. Several people can work on the same
            version: bring their files back one after the other.
          </li>
        </StyledSteps>
      </StyledExportCard>
      {reviews !== undefined && reviews.length > 0 ? (
        <StyledExportCard aria-labelledby="word-review-files-title">
          <StyledExportCardTitle id="word-review-files-title">
            Files brought back
          </StyledExportCardTitle>
          <StyledFiles>
            {reviews.map((review) => (
              <WordReviewFileRow
                key={review.id}
                review={review}
                onOpen={() => onOpen(review.id)}
                onRemove={() => onRemove(review)}
              />
            ))}
          </StyledFiles>
        </StyledExportCard>
      ) : null}
    </StyledStack>
  );
};
