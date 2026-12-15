// Port of the app bar part of lib/ui/home_screen/home_screen.dart: title, search button, overflow
// menu (Display always; Trash and Settings only where the navigation rail does not show them).
// Sort/filter and the selection mode of the app bar come with the books-list tasks.
import MoreVertIcon from '@mui/icons-material/MoreVert';
import SearchIcon from '@mui/icons-material/Search';
import { IconButton, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { t } from '../../core/i18n/en';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { paths } from '../app-shell/routes';
import { useLayout } from '../app-shell/use-layout';

export function HomeAppBar() {
  const layout = useLayout();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const menuId = useId();
  const close = () => setAnchor(null);
  const items = [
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
          <IconButton
            edge="end"
            aria-label={t('bookshelf_more_actions')}
            aria-haspopup="menu"
            aria-controls={anchor ? menuId : undefined}
            aria-expanded={anchor ? true : undefined}
            onClick={(event) => setAnchor(event.currentTarget)}
          >
            <MoreVertIcon />
          </IconButton>
          <Menu id={menuId} anchorEl={anchor} open={anchor !== null} onClose={close}>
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
