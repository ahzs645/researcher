import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type WordFileNotice } from '@/local-db/research/manuscript/manuscriptWordNotices';

type ManuscriptImportFileNoticesProps = {
  notices: WordFileNotice[] | undefined;
};

const StyledPanel = styled.section`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.color.orange};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[3]};
  padding: ${themeCssVariables.spacing[3]};
`;

const StyledTitle = styled.h3`
  font-size: ${themeCssVariables.font.size.sm};
  font-weight: ${themeCssVariables.font.weight.semiBold};
  margin: 0 0 ${themeCssVariables.spacing[1]};
`;

const StyledExplanation = styled.span`
  color: ${themeCssVariables.font.color.secondary};
`;

const StyledDetails = styled.ul`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
  margin: ${themeCssVariables.spacing[1]} 0 0;
  max-height: 240px;
  overflow-y: auto;
  padding-left: ${themeCssVariables.spacing[5]};
  user-select: text;
`;

const StyledQuote = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
`;

const GROUPS = [
  { outcome: 'LOST', title: 'In this Word file but not imported' },
  { outcome: 'ACCEPTED', title: 'Taken as final without asking' },
] as const;

// Shown before anything is written: what stays behind in the Word file, and
// which tracked changes the import settles on the reader's behalf.
export const ManuscriptImportFileNotices = ({
  notices = [],
}: ManuscriptImportFileNoticesProps) => {
  if (notices.length === 0) return null;
  return (
    <StyledPanel aria-label="What the Word file contains">
      {GROUPS.map(({ outcome, title }) => {
        const group = notices.filter((notice) => notice.outcome === outcome);
        if (group.length === 0) return null;
        return (
          <div key={outcome}>
            <StyledTitle>{title}</StyledTitle>
            {group.map((notice) => {
              const heading = (
                <>
                  <strong>{notice.label}</strong>{' '}
                  <StyledExplanation>{notice.explanation}</StyledExplanation>
                </>
              );
              return (
                <div key={notice.id}>
                  {heading}
                  {notice.details.length > 0 ? (
                    <StyledDetails>
                      {notice.details.map((detail, index) => (
                        <li key={`${notice.id}-${index}`}>
                          {detail.author === undefined ? null : (
                            <strong>{detail.author}: </strong>
                          )}
                          {detail.text}
                          {detail.quote === undefined ? null : (
                            <StyledQuote>on “{detail.quote}”</StyledQuote>
                          )}
                        </li>
                      ))}
                    </StyledDetails>
                  ) : null}
                </div>
              );
            })}
          </div>
        );
      })}
    </StyledPanel>
  );
};
