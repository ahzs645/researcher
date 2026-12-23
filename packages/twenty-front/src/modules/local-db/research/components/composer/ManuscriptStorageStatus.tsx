import { styled } from '@linaria/react';
import { useCallback, useEffect, useState } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { subscribeToSaveActivity } from '@/local-db/data-source/saveActivity';
import {
  formatFreeSpace,
  isStorageLow,
  readStorageProtection,
  requestPersistentStorage,
  type StorageProtection,
} from '@/local-db/data-source/storageProtection';

const StyledStatus = styled.div`
  align-items: center;
  color: ${themeCssVariables.font.color.tertiary};
  display: flex;
  flex-wrap: wrap;
  font-size: ${themeCssVariables.font.size.xs};
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledWarning = styled.span`
  color: ${themeCssVariables.color.orange};
`;

// Says whether the browser may throw the papers away on its own.
export const ManuscriptStorageStatus = () => {
  const [protection, setProtection] = useState<StorageProtection | null>(null);
  const [isRefused, setIsRefused] = useState(false);
  const refresh = useCallback(
    () => readStorageProtection().then(setProtection),
    [],
  );

  useEffect(() => {
    void refresh();
    // The first save asks for protection, and any save uses up space.
    return subscribeToSaveActivity((event) => {
      if (event.kind !== 'CHANGED') void refresh();
    });
  }, [refresh]);

  if (protection === null) return null;

  const { isPersisted, freeBytes } = protection;

  return (
    <StyledStatus>
      {isPersisted === true ? (
        <span>
          Your papers are kept in this browser, which will not clear them on its
          own.
        </span>
      ) : (
        <>
          <span>
            Your papers are kept only in this browser, which may clear them when
            the disk is nearly full. Download a copy now and then.
          </span>
          <Button
            title="Ask the browser to keep them"
            variant="tertiary"
            size="small"
            onClick={() =>
              void requestPersistentStorage().then((isGranted) => {
                setIsRefused(isGranted !== true);
                return refresh();
              })
            }
          />
          {isRefused ? (
            <span role="status">
              The browser said no for now. It may agree once you have used this
              site more, or bookmarked it.
            </span>
          ) : null}
        </>
      )}
      {isDefined(freeBytes) && isStorageLow(protection) ? (
        <StyledWarning>
          Only {formatFreeSpace(freeBytes)} of storage is left.
        </StyledWarning>
      ) : null}
    </StyledStatus>
  );
};
