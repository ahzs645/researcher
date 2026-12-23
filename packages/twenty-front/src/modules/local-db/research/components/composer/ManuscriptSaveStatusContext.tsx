import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';

import {
  createManuscriptSaveStatusStore,
  type ManuscriptSaveState,
  type ManuscriptSaveStatusStore,
} from '@/local-db/research/components/composer/manuscriptSaveStatusStore';

// Outside a composer nothing shows the status, but saving works the same.
const ManuscriptSaveStatusContext = createContext<ManuscriptSaveStatusStore>(
  createManuscriptSaveStatusStore(),
);

export const ManuscriptSaveStatusProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const [store] = useState(createManuscriptSaveStatusStore);

  useEffect(() => {
    const saveNow = () => void store.flush();
    const saveWhenHidden = () => {
      if (document.visibilityState === 'hidden') saveNow();
    };
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      saveNow();
      // The save has only just started, so the page has to stay for it.
      if (store.getState() !== 'saved') event.preventDefault();
    };
    document.addEventListener('visibilitychange', saveWhenHidden);
    window.addEventListener('pagehide', saveNow);
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => {
      document.removeEventListener('visibilitychange', saveWhenHidden);
      window.removeEventListener('pagehide', saveNow);
      window.removeEventListener('beforeunload', warnBeforeLeaving);
    };
  }, [store]);

  return (
    <ManuscriptSaveStatusContext.Provider value={store}>
      {children}
    </ManuscriptSaveStatusContext.Provider>
  );
};

export const useManuscriptSaveStatus = (): ManuscriptSaveStatusStore =>
  useContext(ManuscriptSaveStatusContext);

export const useManuscriptSaveState = (): ManuscriptSaveState => {
  const store = useManuscriptSaveStatus();
  return useSyncExternalStore(store.subscribe, store.getState);
};
