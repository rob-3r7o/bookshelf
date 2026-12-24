// Port of the app bar part of lib/ui/home_screen/home_screen.dart: title, search button, overflow
// menu (Sort/filter and Display always; Trash and Settings only where the navigation rail does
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
import { useLayout } from '../app-shell/use-layout';

export function HomeAppBar({
  onOpenSortFilter,
  filtersActive,
}: {
  onOpenSortFilter: () => void;
  filtersActive: boolean;
}) {
  const layout = useLayout();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const menuId = useId();
  const close = () => setAnchor(null);
  // The sheet opens after the menu has closed, so it remembers the menu button (not the vanished
  // menu item) as the place to give focus back to.
  const openSheetAfterClose = useRef(false);
  const items = [
    { to: paths.series, label: t('bookshelf_series_all') },
    { to: paths.quotes, label: t('bookshelf_quotes') },
    ...(layout === 'phone' ? [{ to: paths.trash, label: t('bookshelf_trash') }] : []),
    { to: paths.display, label: t('display') },
    ...(layout === 'phone' ? [{ to: paths.settings, label: t('settings') }] : []),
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
            aria-label={t('bookshelf_more_actions')}
            aria-haspopup="menu"
            aria-controls={anchor ? menuId : undefined}
            aria-expanded={anchor ? true : undefined}
            onClick={(event) => setAnchor(event.currentTarget)}
          >
            <Badge color="primary" variant="dot" invisible={!filtersActive || layout !== 'phone'}>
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
                  if (openSheetAfterClose.current) {
                    openSheetAfterClose.current = false;
                    onOpenSortFilter();
                  }
                },
              },
            }}
          >
            <MenuItem
              onClick={() => {
                openSheetAfterClose.current = true;
                close();
              }}
            >
              <ListItemText>{t('sort_filter')}</ListItemText>
            </MenuItem>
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
