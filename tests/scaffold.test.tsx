import { createElement } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/app';

afterEach(cleanup);

describe('App without browser storage (jsdom)', () => {
  it('explains that storage is unavailable instead of using a temporary database', async () => {
    render(createElement(App));
    expect(await screen.findByTestId('db-unavailable')).toBeTruthy();
    expect(screen.getByText(/not available in this browser/)).toBeTruthy();
  });
});

describe('dev routes in a build without dev tools', () => {
  it.each(['#/dev/cors-probe', '#/dev/scanner', '#/dev/monthly-charts', '#/dev/backup', '#/dev'])(
    'treats %s as an ordinary URL (no dev screen is rendered)',
    async (hash) => {
      window.location.hash = hash;
      render(createElement(App));
      // The normal app starts (here: stops at the storage check), never a dev screen.
      expect(await screen.findByTestId('db-unavailable')).toBeTruthy();
      expect(screen.queryByText('Dev tools')).toBeNull();
      expect(screen.queryByText(/Loading (probe|dev screen)/)).toBeNull();
      window.location.hash = '';
    },
  );
});
