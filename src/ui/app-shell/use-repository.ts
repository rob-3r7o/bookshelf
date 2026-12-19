// The Repository of the open library, for screens that write (one instance per library).
import { useMemo } from 'react';
import { Repository } from '../../resources/repository';
import { useAppLibrary } from './app-stores';

export function useRepository(): Repository {
  const lib = useAppLibrary();
  return useMemo(() => new Repository(lib), [lib]);
}
