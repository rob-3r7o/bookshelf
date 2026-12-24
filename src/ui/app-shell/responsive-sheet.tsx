// One primitive for "a panel over the page": a bottom drawer on phones (< 600 px), a dialog from
// 600 px, and, when `sidePanel` is set, a right-hand panel from 1200 px that leaves the page
// behind it usable (sort/filter updates the list live). Modal variants use MUI's focus trap,
// close on Esc and give focus back to the element that opened them. The side panel is not modal,
// so it does the same by hand.
import CloseIcon from '@mui/icons-material/Close';
import {
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  Drawer,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { t } from '../../core/i18n/en';
import { useLayout } from './use-layout';

export interface ResponsiveSheetProps {
  open: boolean;
  onClose: () => void;
  /** The drawer or dialog has faded out, and with it its hold on the focus. */
  onClosed?: () => void;
  /** Visible heading; also the accessible name of the dialog. */
  title: string;
  children: ReactNode;
  /** Buttons shown under the content (right-aligned on dialogs). */
  actions?: ReactNode;
  /** From 1200 px show a non-modal right-hand panel instead of a dialog. */
  sidePanel?: boolean;
  /** Dialog width from 600 px (default `sm`). */
  maxWidth?: 'xs' | 'sm' | 'md';
  'data-testid'?: string;
}

function SheetHeader({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  return (
    <Stack direction="row" sx={{ alignItems: 'center', px: 3, pt: 2, pb: 1 }}>
      <Typography
        id={id}
        variant="h6"
        component="h2"
        // A long word in large text must not push the button off the screen.
        sx={{ flex: 1, minWidth: 0, hyphens: 'auto', overflowWrap: 'anywhere' }}
      >
        {title}
      </Typography>
      <IconButton aria-label={t('bookshelf_close')} onClick={onClose} edge="end">
        <CloseIcon />
      </IconButton>
    </Stack>
  );
}

export function ResponsiveSheet({
  open,
  onClose,
  onClosed,
  title,
  children,
  actions,
  sidePanel = false,
  maxWidth = 'sm',
  'data-testid': testId,
}: ResponsiveSheetProps) {
  const layout = useLayout();
  const titleId = useId();
  const transition = { onExited: () => onClosed?.() };
  const header = <SheetHeader id={titleId} title={title} onClose={onClose} />;
  const body = (
    <Box sx={{ px: 3, pb: actions ? 1 : 3, overflowY: 'auto', overscrollBehavior: 'contain' }}>
      {children}
    </Box>
  );
  const footer = actions ? (
    <Stack
      direction="row"
      spacing={1}
      useFlexGap
      sx={{ flexWrap: 'wrap', justifyContent: 'flex-end', px: 3, pb: 2, pt: 1 }}
    >
      {actions}
    </Stack>
  ) : null;

  if (layout === 'desktop' && sidePanel) {
    return (
      <SidePanel open={open} onClose={onClose} titleId={titleId} testId={testId}>
        {header}
        {body}
        {footer}
      </SidePanel>
    );
  }

  if (layout === 'phone') {
    return (
      <Drawer
        anchor="bottom"
        open={open}
        onClose={onClose}
        data-testid={testId}
        slotProps={{
          transition,
          paper: {
            role: 'dialog',
            'aria-modal': true,
            'aria-labelledby': titleId,
            sx: { maxHeight: '90dvh', borderTopLeftRadius: 28, borderTopRightRadius: 28 },
          },
        }}
      >
        {header}
        {body}
        {footer}
      </Drawer>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth={maxWidth}
      aria-labelledby={titleId}
      data-testid={testId}
      slotProps={{ transition }}
    >
      {header}
      <DialogContent sx={{ pt: 1 }}>{children}</DialogContent>
      {actions ? <DialogActions sx={{ px: 3, pb: 2 }}>{actions}</DialogActions> : null}
    </Dialog>
  );
}

function SidePanel({
  open,
  onClose,
  titleId,
  testId,
  children,
}: {
  open: boolean;
  onClose: () => void;
  titleId: string;
  testId: string | undefined;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  // A persistent drawer has no focus trap or restore: move focus in on open, back on close.
  useEffect(() => {
    if (!open) return undefined;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus();
    return () => {
      if (trigger?.isConnected) trigger.focus();
    };
  }, [open]);

  return (
    <Drawer
      variant="persistent"
      anchor="right"
      open={open}
      data-testid={testId}
      // Read by `isModalOpen`: an open side panel suppresses the page shortcuts like a dialog.
      data-side-panel-open={open ? 'true' : undefined}
      slotProps={{
        paper: {
          ref: panel,
          role: 'dialog',
          'aria-modal': false,
          'aria-labelledby': titleId,
          tabIndex: -1,
          onKeyDown: (event: React.KeyboardEvent) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              onClose();
            }
          },
          sx: { width: 380, maxWidth: '100vw', outline: 'none' },
        },
      }}
    >
      {children}
    </Drawer>
  );
}
