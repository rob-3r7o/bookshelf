// What the address of the page for a shared picture says (service-worker/share-target.js writes it).
import type { SharedProblem } from './share-cover-problem';

export type SharedAddress = { token: string } | { problem: SharedProblem };

export function readSharedAddress(search: string): SharedAddress {
  const params = new URLSearchParams(search);
  const error = params.get('error');
  if (error === 'size' || error === 'storage' || error === 'missed') return { problem: error };
  const token = params.get('token');
  return token ? { token } : { problem: 'gone' };
}
