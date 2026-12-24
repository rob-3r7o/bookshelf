// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Announcer } from '../../src/ui/settings-screen/announcer';

afterEach(cleanup);

it('says a message at once, but not while a dialog hides the page from screen readers', async () => {
  const { container, rerender } = render(<Announcer message="" />);
  const region = screen.getByRole('status');
  rerender(<Announcer message="Working" />);
  expect(region.textContent).toBe('Working');
  container.setAttribute('aria-hidden', 'true'); // as MUI does until a dialog has faded out
  rerender(<Announcer message="Nearly done" />);
  rerender(<Announcer message="Done" />);
  await new Promise((resolve) => setTimeout(resolve, 120));
  expect(region.textContent).toBe('Working');
  container.removeAttribute('aria-hidden');
  await waitFor(() => expect(region.textContent).toBe('Done'));
});
