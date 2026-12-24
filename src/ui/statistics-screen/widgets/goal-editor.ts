import { MAX_GOAL } from '../../../model/yearly-challenge';

export function parseGoalInput(value: string): number | null | 'invalid' {
  if (value === '') return null;
  if (!/^\d+$/.test(value)) return 'invalid';
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number > MAX_GOAL) return 'invalid';
  return number === 0 ? null : number;
}

export function stepGoalInput(value: string, delta: number): string {
  const parsed = parseGoalInput(value);
  if (parsed === 'invalid') return value;
  return String(Math.max(0, Math.min(MAX_GOAL, (parsed ?? 0) + delta)));
}

export function displayGoal(value: number | null): number | null {
  return value !== null && value > 0 ? value : null;
}
