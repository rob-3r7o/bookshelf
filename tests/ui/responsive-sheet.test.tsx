// ResponsiveSheet: bottom drawer on phones, dialog from 600 px, side panel from 1200 px; focus
// goes in on open, Esc closes, focus returns to the trigger.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { isModalOpen } from '../../src/ui/app-shell/shortcuts';
import { ResponsiveSheet } from '../../src/ui/app-shell/responsive-sheet';
import { setViewportWidth } from './helpers/viewport';

afterEach(cleanup);

function Host({ sidePanel = false }: { sidePanel?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>trigger</button>
      <ResponsiveSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Sheet title"
        sidePanel={sidePanel}
        actions={<button>apply</button>}
      >
        <input aria-label="inside" />
      </ResponsiveSheet>
    </>
  );
}

const TABBABLE = 'button, input, [href], select, textarea, [tabindex]';

/** Presses Tab: dispatches the key, then (as a browser would) moves focus to the next tabbable. */
function pressTab(shift = false) {
  const target = document.activeElement ?? document.body;
  const allowed = fireEvent.keyDown(target, { key: 'Tab', shiftKey: shift });
  if (!allowed) return;
  const order = Array.from(document.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    (el) => el.tabIndex >= 0 && !el.hasAttribute('disabled'),
  );
  const at = order.indexOf(target as HTMLElement);
  const next = order[(at + (shift ? -1 : 1) + order.length) % order.length];
  next?.focus();
}

async function openSheet() {
  const trigger = screen.getByText('trigger');
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = await screen.findByRole('dialog');
  return { trigger, dialog };
}

describe.each([
  ['phone', 390],
  ['tablet', 800],
])('%s modal sheet', (_name, width) => {
  it('is a labelled modal dialog, moves focus inside and traps Tab', async () => {
    setViewportWidth(width);
    render(<Host />);
    const { dialog } = await openSheet();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByRole('dialog', { name: 'Sheet title' })).toBe(dialog);
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    // The page behind is inert for assistive technology.
    expect(screen.getByText('trigger').closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('keeps Tab and Shift+Tab inside the sheet', async () => {
    setViewportWidth(width);
    render(<Host />);
    const { dialog } = await openSheet();
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    const visited = new Set<Element | null>();
    for (let i = 0; i < 8; i++) {
      pressTab();
      await act(async () => {});
      expect(dialog.contains(document.activeElement)).toBe(true);
      visited.add(document.activeElement);
    }
    // It really moved between several controls (close button, field, apply button).
    expect(visited.size).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 8; i++) {
      pressTab(true);
      await act(async () => {});
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it('closes on Escape and gives focus back to the trigger', async () => {
    setViewportWidth(width);
    render(<Host />);
    const { trigger, dialog } = await openSheet();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it('closes with the close button', async () => {
    setViewportWidth(width);
    render(<Host />);
    const { trigger } = await openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});

describe('layout choice', () => {
  it('uses a bottom drawer on phones and a dialog from 600 px', async () => {
    setViewportWidth(390);
    const { unmount } = render(<Host />);
    await openSheet();
    expect(document.querySelector('.MuiDrawer-root')).not.toBeNull();
    expect(document.querySelector('.MuiDialog-root')).toBeNull();
    unmount();
    setViewportWidth(800);
    render(<Host />);
    await openSheet();
    expect(document.querySelector('.MuiDialog-root')).not.toBeNull();
    expect(document.querySelector('.MuiDrawer-root')).toBeNull();
  });
});

describe('side panel (>= 1200 px)', () => {
  it('is non-modal: the page stays reachable, focus moves in, Esc closes and restores focus', async () => {
    setViewportWidth(1440);
    render(<Host sidePanel />);
    const { trigger, dialog } = await openSheet();
    expect(dialog.getAttribute('aria-modal')).toBe('false');
    expect(document.querySelector('.MuiDrawer-docked')).not.toBeNull();
    expect(screen.getByText('trigger').closest('[aria-hidden="true"]')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(dialog));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() =>
      expect(trigger.isConnected && document.activeElement === trigger).toBe(true),
    );
  });

  it('suppresses the page shortcuts while open, like a dialog (contract 10)', async () => {
    setViewportWidth(1440);
    render(<Host sidePanel />);
    expect(isModalOpen()).toBe(false);
    const { dialog } = await openSheet();
    expect(isModalOpen()).toBe(true);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(isModalOpen()).toBe(false));
  });

  it('falls back to a dialog below 1200 px', async () => {
    setViewportWidth(1000);
    render(<Host sidePanel />);
    await openSheet();
    expect(document.querySelector('.MuiDialog-root')).not.toBeNull();
  });
});

it('keeps working when closed and reopened', async () => {
  setViewportWidth(390);
  render(<Host />);
  for (let i = 0; i < 2; i++) {
    const { trigger, dialog } = await openSheet();
    act(() => {
      fireEvent.keyDown(dialog, { key: 'Escape' });
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  }
});
