// A list of actions anchored to the thing that opened it: a MUI `Menu` from 600 px, a bottom
// sheet below that (plans/phase-3.md contract 10). The sibling of `ResponsiveSheet` for lists of
// commands rather than panels with content; `ResponsiveSheet` itself is unchanged.
// Both variants are modal: arrow keys move through the items, Enter activates, Esc closes, Tab
// closes the menu, and focus goes back to the element that opened it.
import { Drawer, Menu, MenuList, Typography, useTheme } from '@mui/material';
import type { ReactNode } from 'react';
import { useLayout } from './use-layout';

export interface ResponsiveMenuProps {
  open: boolean;
  onClose: () => void;
  /** The element the menu hangs from (>= 600 px); the sheet below that ignores it. */
  anchorEl: HTMLElement | null;
  /** Heading of the bottom sheet and accessible name of both variants. */
  title: string;
  /** `MenuItem`s (an array or a single element, not a Fragment: MUI skips Fragment children). */
  children: ReactNode;
  'data-testid'?: string;
}

export function ResponsiveMenu({
  open,
  onClose,
  anchorEl,
  title,
  children,
  'data-testid': testId,
}: ResponsiveMenuProps) {
  const layout = useLayout();
  const side = useTheme().direction === 'rtl' ? 'right' : 'left';

  if (layout === 'phone') {
    return (
      <Drawer
        anchor="bottom"
        open={open}
        onClose={onClose}
        data-testid={testId}
        slotProps={{
          paper: {
            role: 'dialog',
            'aria-modal': true,
            'aria-label': title,
            sx: { maxHeight: '90dvh', borderTopLeftRadius: 28, borderTopRightRadius: 28, pb: 1 },
          },
        }}
      >
        <Typography variant="h6" component="h2" sx={{ px: 3, pt: 2, pb: 0.5 }}>
          {title}
        </Typography>
        <MenuList autoFocusItem={open} aria-label={title} sx={{ pb: 1 }}>
          {children}
        </MenuList>
      </Drawer>
    );
  }

  return (
    <Menu
      open={open && anchorEl !== null}
      onClose={onClose}
      anchorEl={anchorEl}
      anchorOrigin={{ vertical: 'bottom', horizontal: side }}
      transformOrigin={{ vertical: 'top', horizontal: side }}
      data-testid={testId}
      slotProps={{ list: { 'aria-label': title } }}
    >
      {children}
    </Menu>
  );
}
