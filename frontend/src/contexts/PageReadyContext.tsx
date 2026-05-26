import { createContext, useContext, useEffect, ReactNode } from 'react';

type OnReadyCallback = (() => void) | null;

const PageReadyContext = createContext<OnReadyCallback>(null);

export function PageReadyProvider({ children, onReady }: { children: ReactNode; onReady: () => void }) {
  return (
    <PageReadyContext.Provider value={onReady}>
      {children}
    </PageReadyContext.Provider>
  );
}

/** True si on est en mode préchargement (on ne doit pas utiliser le cache pour signaler "prêt") */
export function useIsPreloading() {
  return useContext(PageReadyContext) != null;
}

/** Appeler quand la page a fini de charger. Si onReady est défini (mode préchargement), le déclenche. */
export function usePageReady(ready: boolean) {
  const onReady = useContext(PageReadyContext);

  useEffect(() => {
    if (ready && onReady) {
      onReady();
    }
  }, [ready, onReady]);
}
