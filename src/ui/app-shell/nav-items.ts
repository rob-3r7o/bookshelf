// The top-level sections of the app and where they show up.
import AutoStoriesIcon from '@mui/icons-material/AutoStories';
import BarChartIcon from '@mui/icons-material/BarChart';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import ExploreIcon from '@mui/icons-material/Explore';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import type { SvgIconComponent } from '@mui/icons-material';
import type { StringKey } from '../../core/i18n/en';
import { paths, type Section } from './routes';

export interface NavItem {
  section: Section;
  path: string;
  label: StringKey;
  Icon: SvgIconComponent;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { section: 'books', path: paths.home, label: 'books_settings', Icon: AutoStoriesIcon },
  { section: 'discover', path: paths.discover, label: 'bookshelf_discover', Icon: ExploreIcon },
  { section: 'statistics', path: paths.statistics, label: 'statistics', Icon: BarChartIcon },
  { section: 'trash', path: paths.trash, label: 'bookshelf_trash', Icon: DeleteOutlinedIcon },
  { section: 'settings', path: paths.settings, label: 'settings', Icon: SettingsOutlinedIcon },
];

/**
 * Bottom bar on phones: the sections of Dart's bottom bar, and Discover, which Dart does not have.
 * Trash and Settings are in the menu.
 */
export const BOTTOM_NAV_ITEMS = NAV_ITEMS.filter(
  (i) => i.section !== 'trash' && i.section !== 'settings',
);
