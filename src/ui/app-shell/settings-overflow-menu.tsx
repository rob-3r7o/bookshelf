// The overflow menu of the Statistics page on phones: just Settings (lib/ui/home_screen/
// home_screen.dart builds the same one-item menu for every page but Books). From 600 px the
// navigation rail already shows Settings, so nothing is rendered there.
import MoreVertIcon from '@mui/icons-material/MoreVert';
import { Badge, IconButton, ListItemText, Menu, MenuItem } from '@mui/material';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { t } from '../../core/i18n/en';
import { paths } from './routes';
import { useSyncAttention, withAttention } from './use-auto-sync';
import { useLayout } from './use-layout';

export function SettingsOverflowMenu() {
  const layout = useLayout();
  const waits = useSyncAttention();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const menuId = useId();
  if (layout !== 'phone') return null;
  return (
    <>
      <IconButton
        edge="end"
        aria-label={withAttention(t('bookshelf_more_actions'), waits)}
        aria-haspopup="menu"
        aria-controls={anchor ? menuId : undefined}
        aria-expanded={anchor ? true : undefined}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        <Badge color="error" variant="dot" invisible={!waits}>
          <MoreVertIcon />
        </Badge>
      </IconButton>
      <Menu id={menuId} anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
        <MenuItem component={Link} to={paths.settings} onClick={() => setAnchor(null)}>
          <ListItemText>{withAttention(t('settings'), waits)}</ListItemText>
        </MenuItem>
      </Menu>
    </>
  );
}
