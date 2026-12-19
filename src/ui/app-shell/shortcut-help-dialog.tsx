// The "?" dialog: lists every registered shortcut that has a description.
import { Box, Button, Stack, Typography } from '@mui/material';
import { t } from '../../core/i18n/en';
import { ResponsiveSheet } from './responsive-sheet';
import { formatShortcut } from './shortcuts';
import type { ShortcutRegistry } from './shortcuts-context';

export function ShortcutHelpDialog({
  open,
  onClose,
  registry,
}: {
  open: boolean;
  onClose: () => void;
  registry: ShortcutRegistry;
}) {
  // Read when the dialog opens (registrations change without re-rendering this component).
  const rows = open
    ? [
        ...new Map(
          registry.list().map((r) => {
            const keys = (typeof r.keys === 'string' ? [r.keys] : r.keys)
              .map((k) => formatShortcut(k, registry.isMac))
              .join(' / ');
            return [`${r.description}|${keys}`, { description: r.description!, keys }] as const;
          }),
        ).values(),
      ]
    : [];
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={t('bookshelf_shortcuts_title')}
      actions={<Button onClick={onClose}>{t('bookshelf_close')}</Button>}
      data-testid="shortcut-help"
    >
      <Stack component="dl" spacing={1} sx={{ m: 0 }}>
        {rows.map((row) => (
          <Stack key={`${row.description}|${row.keys}`} direction="row" spacing={2}>
            <Box component="dt" sx={{ minWidth: 96, fontFamily: 'monospace', fontWeight: 600 }}>
              <kbd>{row.keys}</kbd>
            </Box>
            <Typography component="dd" sx={{ m: 0 }}>
              {t(row.description)}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </ResponsiveSheet>
  );
}
