// Port of the app bar part of lib/ui/home_screen/home_screen.dart: title, search button, overflow
// menu (Sort/filter, Select and Display always; Trash and Settings only where the navigation rail does
// not show them). From 600 px Sort/filter is also a toolbar button. A dot marks active filters.
import FilterListIcon from '@mui/icons-material/FilterList';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import SearchIcon from '@mui/icons-material/Search';
import { Badge, IconButton, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { t } from '../../core/i18n/en';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { paths } from '../app-shell/routes';
import { useSyncAttention, withAttention } from '../app-shell/use-auto-sync';
import { useLayout } from '../app-shell/use-layout';

export function HomeAppBar({
  onOpenSortFilter,
  onSelect,
  filtersActive,
}: {
  onOpenSortFilter: () => void;
  /** Starts choosing books; left out when there are none. */
  onSelect?: () => void;
  filtersActive: boolean;
}) {
  const layout = useLayout();
  // From 600 px the navigation beside the page shows it.
  const waits = useSyncAttention() && layout === 'phone';
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const menuId = useId();
  const close = () => setAnchor(null);
  // These wait until the menu has closed: the sheet then remembers the menu button (not the vanished
  // menu item) as the place to give focus back to, and Select replaces this bar, menu included.
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const closeThen = (next: () => void) => {
    afterClose.current = next;
    close();
  };
  const items = [
    { to: paths.series, label: t('bookshelf_series_all') },
    { to: paths.quotes, label: t('bookshelf_quotes') },
    ...(layout === 'phone' ? [{ to: paths.trash, label: t('bookshelf_trash') }] : []),
    { to: paths.display, label: t('display') },
    ...(layout === 'phone'
      ? [{ to: paths.settings, label: withAttention(t('settings'), waits) }]
      : []),
  ];
  return (
    <ScreenAppBar
      title={t('bookshelf_app_name')}
      actions={
        <>
          <Tooltip title={`${t('search_in_books')} (/)`}>
            <IconButton component={Link} to={paths.search} aria-label={t('search_in_books')}>
              <SearchIcon />
            </IconButton>
          </Tooltip>
          {layout !== 'phone' ? (
            <Tooltip title={`${t('sort_filter')} (F)`}>
              <IconButton aria-label={t('sort_filter')} onClick={onOpenSortFilter}>
                <Badge color="primary" variant="dot" invisible={!filtersActive}>
                  <FilterListIcon />
                </Badge>
              </IconButton>
            </Tooltip>
          ) : null}
          <IconButton
            edge="end"
            aria-label={withAttention(t('bookshelf_more_actions'), waits)}
            aria-haspopup="menu"
            aria-controls={anchor ? menuId : undefined}
            aria-expanded={anchor ? true : undefined}
            onClick={(event) => setAnchor(event.currentTarget)}
          >
            <Badge
              color={waits ? 'error' : 'primary'}
              variant="dot"
              invisible={!waits && (!filtersActive || layout !== 'phone')}
            >
              <MoreVertIcon />
            </Badge>
          </IconButton>
          <Menu
            id={menuId}
            anchorEl={anchor}
            open={anchor !== null}
            onClose={close}
            slotProps={{
              transition: {
                onExited: () => {
                  const next = afterClose.current;
                  afterClose.current = undefined;
                  next?.();
                },
              },
            }}
          >
            <MenuItem onClick={() => closeThen(onOpenSortFilter)}>
              <ListItemText>{t('sort_filter')}</ListItemText>
            </MenuItem>
            {onSelect ? (
              <MenuItem onClick={() => closeThen(onSelect)}>
                <ListItemText>{t('bookshelf_select')}</ListItemText>
              </MenuItem>
            ) : null}
            {items.map((item) => (
              <MenuItem key={item.to} component={Link} to={item.to} onClick={close}>
                <ListItemText>{item.label}</ListItemText>
              </MenuItem>
            ))}
          </Menu>
        </>
      }
    />
  );
}
