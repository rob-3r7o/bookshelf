// Port of lib/ui/settings_screen/settings_screen.dart; the default format dialog takes the one
// part of lib/ui/settings_screen/widgets/settings_dialog_button.dart it needs.
// Dropped (plans/phase-5a.md, decision 1): community, feedback, translation, changelog, rating and
// developer tiles, which lead to Openreads' maintainers or have no web meaning. Language is 5B.
// The version is plain text: Dart's only action on it unlocked the developer screen.
import BookIcon from '@mui/icons-material/Book';
import CheckIcon from '@mui/icons-material/Check';
import CodeIcon from '@mui/icons-material/Code';
import ColorLensIcon from '@mui/icons-material/ColorLens';
import CopyrightIcon from '@mui/icons-material/Copyright';
import DeleteIcon from '@mui/icons-material/Delete';
import DescriptionIcon from '@mui/icons-material/Description';
import FavoriteIcon from '@mui/icons-material/Favorite';
import ImageIcon from '@mui/icons-material/Image';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import RocketLaunchIcon from '@mui/icons-material/RocketLaunch';
import SellIcon from '@mui/icons-material/Sell';
import SettingsBackupRestoreIcon from '@mui/icons-material/SettingsBackupRestore';
import ViewColumnIcon from '@mui/icons-material/ViewColumn';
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
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { BookFormat } from '../../core/constants/enums/book-format';
import { t, type StringKey } from '../../core/i18n/en';
import { useAppLibrary, useAppStores, useDefaultBooksFormat } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';

const OPENREADS_URL = 'https://github.com/mateusz-bak/openreads';
const LICENCE_URL = `${OPENREADS_URL}/blob/master/LICENSE`;
const SPONSOR_URL = 'https://github.com/sponsors/mateusz-bak';

const FORMATS: [BookFormat, StringKey][] = [
  [BookFormat.paperback, 'book_format_paperback'],
  [BookFormat.hardcover, 'book_format_hardcover'],
  [BookFormat.ebook, 'book_format_ebook'],
  [BookFormat.audiobook, 'book_format_audiobook'],
];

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

function Tile({
  icon,
  title,
  description,
  ...action
}: { icon: ReactNode; title: string; description?: string } & TileAction) {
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

function Section({ title, children }: { title: string; children: ReactNode }) {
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

function DefaultFormatDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { defaultFormat } = useAppStores();
  const current = useDefaultBooksFormat((s) => s.bookFormat);
  const titleId = useId();
  return (
    <Dialog open={open} onClose={onClose} aria-labelledby={titleId} fullWidth maxWidth="xs">
      <DialogTitle id={titleId}>{t('default_books_format')}</DialogTitle>
      <List sx={{ pt: 0 }}>
        {FORMATS.map(([format, label]) => (
          <ListItem key={format} disablePadding>
            <ListItemButton
              component="button"
              type="button"
              autoFocus={format === current}
              selected={format === current}
              aria-current={format === current ? 'true' : undefined}
              onClick={() => {
                defaultFormat.getState().setBookFormat(format);
                onClose();
              }}
              sx={[focusSx, { width: '100%', textAlign: 'left', px: 3 }]}
            >
              <ListItemText primary={t(label)} />
              {format === current ? <CheckIcon color="primary" /> : null}
            </ListItemButton>
          </ListItem>
        ))}
      </List>
    </Dialog>
  );
}

export function SettingsScreen() {
  const { appVersion } = useAppLibrary();
  const format = useDefaultBooksFormat((s) => s.bookFormat);
  const [formatOpen, setFormatOpen] = useState(false);
  const formatLabel = FORMATS.find(([value]) => value === format)?.[1];

  return (
    <>
      <ScreenAppBar title={t('settings')} back="always" />
      <Box sx={{ maxWidth: 640, pb: 2 }} data-testid="route-settings">
        <Section title={t('books_settings')}>
          <Tile icon={<DeleteIcon />} title={t('deleted_books')} to={paths.trash} />
          <Tile
            icon={<BookIcon />}
            title={t('default_books_format')}
            description={formatLabel && t(formatLabel)}
            onClick={() => setFormatOpen(true)}
          />
          <Tile icon={<ViewColumnIcon />} title={t('tabs_order')} to={paths.settingsListsOrder} />
          <Tile icon={<SellIcon />} title={t('set_default_tags')} to={paths.settingsDefaultTags} />
          <Tile
            icon={<ImageIcon />}
            title={t('download_missing_covers')}
            to={paths.settingsMissingCovers}
          />
        </Section>
        <Section title={t('app')}>
          <Tile
            icon={<SettingsBackupRestoreIcon />}
            title={t('backup_and_restore')}
            to={paths.settingsBackup}
          />
          <Tile icon={<ColorLensIcon />} title={t('apperance')} to={paths.settingsAppearance} />
        </Section>
        <Section title={t('about')}>
          <ListItem>
            <ListItemIcon>
              <RocketLaunchIcon />
            </ListItemIcon>
            <ListItemText primary={t('version')} secondary={appVersion} />
          </ListItem>
          <Tile
            icon={<CopyrightIcon />}
            title={t('licence')}
            description={t('bookshelf_licence_name')}
            href={LICENCE_URL}
          />
          <Tile
            icon={<DescriptionIcon />}
            title={t('bookshelf_third_party_licences')}
            to={paths.settingsLicences}
          />
          <Tile
            icon={<CodeIcon />}
            title={t('bookshelf_openreads_repository')}
            description={t('bookshelf_based_on_openreads')}
            href={OPENREADS_URL}
          />
          <Tile
            icon={<FavoriteIcon />}
            title={t('bookshelf_openreads_sponsor')}
            href={SPONSOR_URL}
          />
        </Section>
      </Box>
      <DefaultFormatDialog open={formatOpen} onClose={() => setFormatOpen(false)} />
    </>
  );
}
