// Port of lib/ui/settings_screen/widgets/settings_dialog_button.dart: a dialog's buttons are a list
// with the current choice marked. Beside it, the tiles and sections that the settings screens share
// (Dart's `SettingsTile` and `SettingsSection`).
import CheckIcon from '@mui/icons-material/Check';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import {
  Box,
  Dialog,
  DialogTitle,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography,
} from '@mui/material';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';

/** The theme's focus tint alone is faint, so keyboard focus also gets an outline. */
const focusSx = {
  '&.Mui-focusVisible': {
    outline: '2px solid',
    outlineColor: 'primary.main',
    outlineOffset: -2,
  },
} as const;

/** What a tile does: go to a screen, open an outside page in a new tab, or open a dialog. */
type TileAction = { to: string } | { href: string } | { onClick: () => void };

export function Tile({
  icon,
  title,
  description,
  ...action
}: { icon: ReactNode; title: string; description?: ReactNode } & TileAction) {
  const content = (
    <>
      <ListItemIcon>{icon}</ListItemIcon>
      <ListItemText primary={title} secondary={description} sx={{ overflowWrap: 'anywhere' }} />
    </>
  );
  return (
    <ListItem disablePadding>
      {'to' in action ? (
        <ListItemButton component={Link} to={action.to} sx={focusSx}>
          {content}
        </ListItemButton>
      ) : 'href' in action ? (
        <ListItemButton
          component="a"
          href={action.href}
          target="_blank"
          rel="noopener noreferrer"
          sx={focusSx}
        >
          {content}
          <OpenInNewIcon fontSize="small" color="action" sx={{ ml: 1 }} />
        </ListItemButton>
      ) : (
        <ListItemButton
          component="button"
          type="button"
          aria-haspopup="dialog"
          onClick={action.onClick}
          sx={[focusSx, { width: '100%', textAlign: 'left' }]}
        >
          {content}
        </ListItemButton>
      )}
    </ListItem>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <Box component="section" aria-labelledby={id} sx={{ pt: 2 }}>
      <Typography id={id} component="h2" sx={{ px: 2, fontWeight: 'bold', color: 'primary.main' }}>
        {title}
      </Typography>
      <List>{children}</List>
    </Box>
  );
}

export interface Choice<T> {
  value: T;
  label: string;
  note?: string | undefined;
  /** To show the option in its own font. */
  fontFamily?: string | undefined;
}

/** One choice out of a few: picking one applies it and closes the dialog. */
export function ChoiceDialog<T extends string | number | boolean | null>({
  open,
  onClose,
  title,
  choices,
  current,
  onChoose,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  choices: readonly Choice<T>[];
  current: T;
  onChoose: (value: T) => void;
}) {
  const titleId = useId();
  return (
    <Dialog open={open} onClose={onClose} aria-labelledby={titleId} fullWidth maxWidth="xs">
      <DialogTitle id={titleId}>{title}</DialogTitle>
      <List sx={{ pt: 0, overflowY: 'auto' }}>
        {choices.map((choice) => {
          const selected = choice.value === current;
          return (
            <ListItem key={String(choice.value)} disablePadding>
              <ListItemButton
                component="button"
                type="button"
                autoFocus={selected}
                selected={selected}
                aria-current={selected ? 'true' : undefined}
                onClick={() => {
                  onChoose(choice.value);
                  onClose();
                }}
                sx={[focusSx, { width: '100%', textAlign: 'left', px: 3 }]}
              >
                <ListItemText
                  primary={choice.label}
                  secondary={choice.note}
                  slotProps={{ primary: { sx: { fontFamily: choice.fontFamily } } }}
                />
                {selected ? <CheckIcon color="primary" /> : null}
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>
    </Dialog>
  );
}
