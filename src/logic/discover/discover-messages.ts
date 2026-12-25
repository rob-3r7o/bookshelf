// What the page and the worker of Discover send each other: calls of the engine by name, each with
// a number that its answer has too.
import type { LocalEngine } from './engine';

export type EngineRequest = {
  [Method in keyof LocalEngine]: {
    call: number;
    method: Method;
    args: Parameters<LocalEngine[Method]>;
  };
}[keyof LocalEngine];

export type EngineResponse =
  { call: number; ok: true; result: unknown } | { call: number; ok: false; message: string };

/** One call, wherever the engine is. */
export function answer(engine: LocalEngine, { call, method, args }: EngineRequest): EngineResponse {
  try {
    const methods = engine as unknown as Record<string, (...args: unknown[]) => unknown>;
    return { call, ok: true, result: methods[method]!(...args) };
  } catch (e) {
    return { call, ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
