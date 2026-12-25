/// <reference lib="webworker" />
// The engine of Discover off the main thread. Unlike the zip worker it stays, because the catalogue
// takes a while to read: ./engine-client.ts starts it, asks one thing after the other and ends it.
import { answer, type EngineRequest } from './discover-messages';
import { createEngine } from './engine';

const engine = createEngine();

self.onmessage = ({ data }: MessageEvent<EngineRequest>) => self.postMessage(answer(engine, data));
