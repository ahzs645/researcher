import { styled } from '@linaria/react';
import { type KeyboardEvent, useRef, useState } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type ReviewDecision } from '@/local-db/research/word-review/wordReviewTypes';

import { WordReviewBulkActions } from './WordReviewBulkActions';
import {
  acceptDecision,
  canEditWording,
  decideAll,
  isOpen,
  type ReviewEntry,
  type ReviewGroup,
} from './wordReviewEntries';
import { WordReviewItemCard } from './WordReviewItemCard';

type WordReviewListProps = {
  groups: ReviewGroup[];
  isBusy: boolean;
  onDecide: (changes: Record<string, ReviewDecision | undefined>) => void;
  onDecideMany: (
    entries: ReviewEntry[],
    state: 'ACCEPTED' | 'REJECTED',
  ) => void;
};

const StyledList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[5]};
`;

const StyledGroup = styled.section`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledGroupHeader = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: space-between;

  & h3 {
    color: ${themeCssVariables.font.color.primary};
    font-size: ${themeCssVariables.font.size.md};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin: 0;
    overflow-wrap: anywhere;
  }
`;

const StyledKeys = styled.p`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
  margin: 0;

  & kbd {
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.xs};
    font: inherit;
    padding: 0 4px;
  }

  @media (max-width: 720px) {
    display: none;
  }
`;

const isTyping = (target: EventTarget): boolean =>
  target instanceof HTMLElement &&
  target.closest('textarea, input, select') !== null;

export const WordReviewList = ({
  groups,
  isBusy,
  onDecide,
  onDecideMany,
}: WordReviewListProps) => {
  const listRef = useRef<HTMLDivElement>(null);
  const [editedId, setEditedId] = useState<string | null>(null);
  const entries = groups.flatMap((group) => group.entries);

  const focusEntry = (id: string | undefined) => {
    if (id === undefined) return;
    // After the card shows its decision, or its editor is gone.
    requestAnimationFrame(() => {
      const card = [
        ...(listRef.current?.querySelectorAll<HTMLElement>('[data-entry-id]') ??
          []),
      ].find((element) => element.dataset.entryId === id);
      card?.focus();
      card?.scrollIntoView({ block: 'nearest' });
    });
  };

  const decide = (
    entry: ReviewEntry,
    decision: ReviewDecision | undefined,
  ): void => {
    onDecide(decideAll([entry], decision));
    const index = entries.indexOf(entry);
    const next =
      decision === undefined
        ? entry
        : (entries.slice(index + 1).find(isOpen) ??
          entries.slice(0, index).find(isOpen) ??
          entry);
    focusEntry(next.id);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      isTyping(event.target) ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return;
    }
    const focusedId = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-entry-id]',
    )?.dataset.entryId;
    const index = entries.findIndex(({ id }) => id === focusedId);
    const entry = entries[index];
    const act = (action: () => void) => {
      event.preventDefault();
      event.stopPropagation();
      action();
    };
    switch (event.key.toLowerCase()) {
      case 'j':
      case 'arrowdown':
        return act(() =>
          focusEntry(entries[Math.min(entries.length - 1, index + 1)]?.id),
        );
      case 'k':
      case 'arrowup':
        return act(() => focusEntry(entries[Math.max(0, index - 1)]?.id));
    }
    if (entry === undefined || isBusy) return;
    const isUndecided = isOpen(entry);
    switch (event.key.toLowerCase()) {
      case 'a': {
        const accepted = acceptDecision(entry);
        // Both sides changed the words: that is for a click, not for a key.
        if (!isUndecided || accepted === undefined) return;
        if (entry.conflict !== undefined) return;
        return act(() => decide(entry, accepted));
      }
      case 'r':
        if (!isUndecided) return;
        return act(() => decide(entry, { state: 'REJECTED' }));
      case 'e':
        if (!isUndecided || !canEditWording(entry)) return;
        return act(() => setEditedId(entry.id));
      case 'u':
        if (entry.decision === undefined) return;
        return act(() => decide(entry, undefined));
    }
  };

  return (
    <StyledList ref={listRef} onKeyDown={handleKeyDown}>
      <StyledKeys>
        Keys: <kbd>J</kbd> next, <kbd>K</kbd> back, <kbd>A</kbd> accept,{' '}
        <kbd>R</kbd> reject, <kbd>E</kbd> edit, <kbd>U</kbd> undo. Press Tab to
        reach the first change.
      </StyledKeys>
      {groups.map((group) => (
        <StyledGroup key={group.id} aria-label={group.title}>
          <StyledGroupHeader>
            <h3>{group.title}</h3>
            <WordReviewBulkActions
              entries={group.entries}
              scope={`in ${group.title}`}
              isBusy={isBusy}
              onDecide={onDecideMany}
            />
          </StyledGroupHeader>
          {group.entries.map((entry) => (
            <WordReviewItemCard
              key={entry.id}
              entry={entry}
              isEditing={editedId === entry.id}
              isBusy={isBusy}
              onDecide={(decision) => decide(entry, decision)}
              onEdit={(isEditing) => {
                setEditedId(isEditing ? entry.id : null);
                if (!isEditing) focusEntry(entry.id);
              }}
            />
          ))}
        </StyledGroup>
      ))}
    </StyledList>
  );
};
