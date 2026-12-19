// The overflow menu of the Statistics page on phones: just Settings (lib/ui/home_screen/
// home_screen.dart builds the same one-item menu for every page but Books). From 600 px the
// navigation rail already shows Settings, so nothing is rendered there.
import MoreVertIcon from '@mui/icons-material/MoreVert';
import { IconButton, ListItemText, Menu, MenuItem } from '@mui/material';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { t } from '../../core/i18n/en';
import { paths } from './routes';
import { useLayout } from './use-layout';

export function SettingsOverflowMenu() {
  const layout = useLayout();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const menuId = useId();
  if (layout !== 'phone') return null;
  return (
    <>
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
      <Menu id={menuId} anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
        <MenuItem component={Link} to={paths.settings} onClick={() => setAnchor(null)}>
          <ListItemText>{t('settings')}</ListItemText>
        </MenuItem>
      </Menu>
    </>
  );
}
