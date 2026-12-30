// Port of lib/ui/settings_screen/settings_screen.dart.
// Dropped (plans/phase-5a.md, decision 1): community, feedback, translation, changelog, rating and
// developer tiles, which lead to Openreads' maintainers or have no web meaning.
// The version is plain text: Dart's only action on it unlocked the developer screen.
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import BookIcon from '@mui/icons-material/Book';
import CategoryIcon from '@mui/icons-material/Category';
import CodeIcon from '@mui/icons-material/Code';
import ColorLensIcon from '@mui/icons-material/ColorLens';
import CopyrightIcon from '@mui/icons-material/Copyright';
import DeleteIcon from '@mui/icons-material/Delete';
import DescriptionIcon from '@mui/icons-material/Description';
import FavoriteIcon from '@mui/icons-material/Favorite';
import HomeIcon from '@mui/icons-material/Home';
import ImageIcon from '@mui/icons-material/Image';
import PrivacyTipIcon from '@mui/icons-material/PrivacyTip';
import RocketLaunchIcon from '@mui/icons-material/RocketLaunch';
import SellIcon from '@mui/icons-material/Sell';
import SettingsBackupRestoreIcon from '@mui/icons-material/SettingsBackupRestore';
import TroubleshootIcon from '@mui/icons-material/Troubleshoot';
import ViewColumnIcon from '@mui/icons-material/ViewColumn';
import { Badge, Box, ListItem, ListItemIcon, ListItemText } from '@mui/material';
import { useState } from 'react';
import { BookFormat } from '../../core/constants/enums/book-format';
import { t, type StringKey } from '../../core/i18n/en';
import { tg } from '../../core/i18n/genres';
import {
  useAppLibrary,
  useAppStores,
  useDefaultBooksFormat,
  useDiscoverPrefs,
} from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useSyncAttention } from '../app-shell/use-auto-sync';
import { ChoiceDialog, Section, Tile } from './settings-parts';
import { LanguageTile } from './widgets/language-tile';

const SOURCE_URL = 'https://github.com/rob-3r7o/bookshelf';
const LICENCE_URL = `${SOURCE_URL}/blob/main/LICENSE`;
const OPENREADS_URL = 'https://github.com/mateusz-bak/openreads';
const SPONSOR_URL = 'https://github.com/sponsors/mateusz-bak';

const FORMATS: [BookFormat, StringKey][] = [
  [BookFormat.paperback, 'book_format_paperback'],
  [BookFormat.hardcover, 'book_format_hardcover'],
  [BookFormat.ebook, 'book_format_ebook'],
  [BookFormat.audiobook, 'book_format_audiobook'],
];

export function SettingsScreen() {
  const { appVersion } = useAppLibrary();
  const { defaultFormat, discoverPrefs } = useAppStores();
  const format = useDefaultBooksFormat((s) => s.bookFormat);
  const [formatOpen, setFormatOpen] = useState(false);
  const formatLabel = FORMATS.find(([value]) => value === format)?.[1];
  const startPage = useDiscoverPrefs((s) => s.startPage);
  const [startOpen, setStartOpen] = useState(false);
  const syncWaits = useSyncAttention();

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
          <Tile
            icon={<CategoryIcon />}
            title={tg('bookshelf_genres_find')}
            to={paths.settingsMissingGenres}
          />
        </Section>
        <Section title={t('app')}>
          <Tile
            icon={
              <Badge color="error" variant="dot" invisible={!syncWaits}>
                <AccountCircleIcon />
              </Badge>
            }
            title={t('bookshelf_account')}
            description={syncWaits && t('bookshelf_sync_attention')}
            to={paths.settingsAccount}
          />
          <Tile
            icon={<SettingsBackupRestoreIcon />}
            title={t('backup_and_restore')}
            to={paths.settingsBackup}
          />
          <Tile icon={<ColorLensIcon />} title={t('apperance')} to={paths.settingsAppearance} />
          <LanguageTile />
          <Tile
            icon={<HomeIcon />}
            title={t('bookshelf_start_page')}
            description={t(startPage ? 'bookshelf_discover' : 'books_settings')}
            onClick={() => setStartOpen(true)}
          />
        </Section>
        <Section title={t('about')}>
          <ListItem>
            <ListItemIcon>
              <RocketLaunchIcon />
            </ListItemIcon>
            <ListItemText primary={t('version')} secondary={<bdi>{appVersion}</bdi>} />
          </ListItem>
          <Tile
            icon={<CodeIcon />}
            title={t('source_code')}
            description={t('source_code_description')}
            href={SOURCE_URL}
          />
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
            icon={<PrivacyTipIcon />}
            title={t('bookshelf_privacy')}
            to={paths.settingsPrivacy}
          />
          <Tile
            icon={<TroubleshootIcon />}
            title={t('bookshelf_diagnostics_title')}
            description={t('bookshelf_diagnostics_tile')}
            to={paths.settingsDiagnostics}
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
      <ChoiceDialog
        open={formatOpen}
        onClose={() => setFormatOpen(false)}
        title={t('default_books_format')}
        choices={FORMATS.map(([value, label]) => ({ value, label: t(label) }))}
        current={format}
        onChoose={(value) => defaultFormat.getState().setBookFormat(value)}
      />
      <ChoiceDialog
        open={startOpen}
        onClose={() => setStartOpen(false)}
        title={t('bookshelf_start_page')}
        choices={[
          { value: false, label: t('books_settings') },
          { value: true, label: t('bookshelf_discover') },
        ]}
        current={startPage}
        onChoose={(value) => discoverPrefs.getState().setStartPage(value)}
      />
    </>
  );
}
