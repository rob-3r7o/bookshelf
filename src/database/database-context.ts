import { createContext, useContext } from 'react';
import type { DbClient } from './db-client';

export const DatabaseContext = createContext<DbClient | null>(null);

export function useDatabase(): DbClient {
  const db = useContext(DatabaseContext);
  if (!db) throw new Error('useDatabase() outside <DatabaseGate>');
  return db;
}
