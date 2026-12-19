// @vitest-environment jsdom
import { registerStoryGraphTests } from './storygraph-suite';

// jsdom environment: the HTML cleaner uses DOMParser (the browser path).
registerStoryGraphTests();
