// Keeps the trash store loaded and up to date while the calling screen is mounted.
import { useEffect } from 'react';
import { useAppStores } from './app-stores';

export function useTrashSubscription(): void {
  const { trash } = useAppStores();
  useEffect(() => {
    const stop = trash.getState().start();
    void trash.getState().load();
    return stop;
  }, [trash]);
}
