// @vitest-environment jsdom
// A page that reloads itself after an update must not cut off a job of a page that loads on its own.
import { afterEach, expect, it } from 'vitest';
import { jobsRunning, otherJobs } from '../../src/ui/app-shell/reload-once';
import { stubLibrary, stubStores } from './helpers/app-harness';

afterEach(() => otherJobs.clear());

it('counts the jobs that such pages have named', () => {
  const stores = stubStores(stubLibrary());
  let isBusy = false;
  expect(jobsRunning(stores)).toBe(false);
  otherJobs.add(() => isBusy);
  expect(jobsRunning(stores)).toBe(false);
  isBusy = true;
  expect(jobsRunning(stores)).toBe(true);
});
