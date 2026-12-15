import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../src/app';

describe('App without browser storage (jsdom)', () => {
  it('explains that storage is unavailable instead of using a temporary database', async () => {
    render(createElement(App));
    expect(await screen.findByTestId('db-unavailable')).toBeTruthy();
    expect(screen.getByText(/not available in this browser/)).toBeTruthy();
  });
});
