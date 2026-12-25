// Port of lib/ui/book_screen/widgets/book_screen_app_bar.dart: back button and the overflow menu.
// Dart built the menu from a mutable list and chose by INDEX; here every item has an id.
// Edit, Duplicate and Similar books are links, Delete / Restore / Delete permanently ask first.
// From 600 px Edit is also a visible toolbar button.
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import EditIcon from '@mui/icons-material/Edit';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import {
  AppBar,
  Button,
  Dialog,
  DialogActions,
  DialogTitle,
  IconButton,
  ListItemText,
  Menu,
  MenuItem,
  Toolbar,
  Tooltip,
} from '@mui/material';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { t, type StringKey } from '../../core/i18n/en';
import { mirrorInRtl } from '../common/rtl';
import { bookMenuItems, type BookMenuItemId } from './book-menu';
import { paths } from '../app-shell/routes';
import { useGoBack } from '../app-shell/use-go-back';
import { useLayout } from '../app-shell/use-layout';

type Confirm = 'delete' | 'restore' | 'delete-permanently';

const CONFIRM_QUESTION: Record<Confirm, StringKey> = {
  delete: 'delete_book_question',
  restore: 'restore_book_question',
  'delete-permanently': 'delete_perm_question',
};

/** The entries that lead to another page. */
const LINKS: Partial<Record<BookMenuItemId, (id: number) => string>> = {
  edit: paths.bookEdit,
  duplicate: paths.bookDuplicate,
  similar: (id) => paths.discoverBook(`own-${id}`),
};

/** Delete asks about a book in the library; Restore and Delete permanently about one in the trash. */
const confirmApplies = (action: Confirm, deleted: boolean): boolean =>
  action === 'delete' ? !deleted : deleted;

export function BookScreenAppBar({
  id,
  deleted,
  onConfirm,
}: {
  id: number;
  deleted: boolean;
  /** The user said Yes to a confirmation; the screen performs the action and navigates. */
  onConfirm: (action: Confirm) => void;
}) {
  const goBack = useGoBack();
  const layout = useLayout();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  // `confirm` stays set while the dialog fades out, so the question does not go blank.
  const [confirm, setConfirm] = useState<Confirm>('delete');
  const [confirmOpen, setConfirmOpen] = useState(false);
  // The question opens after the menu has closed, so the dialog remembers the menu button (not
  // the vanished menu item) as the place to give focus back to.
  const pending = useRef<Confirm | null>(null);
  // A question is only valid for the state it was asked in: when a library event moves the book
  // out of it (restored, deleted elsewhere), the dialog closes instead of acting on the new state.
  if (confirmOpen && !confirmApplies(confirm, deleted)) setConfirmOpen(false);
  const menuId = useId();
  const questionId = useId();
  const close = () => setAnchor(null);
  const items = bookMenuItems(deleted);

  return (
    <AppBar position="sticky" sx={{ bgcolor: 'background.default', color: 'text.primary' }}>
      <Toolbar>
        <IconButton edge="start" aria-label={t('bookshelf_back')} onClick={goBack} sx={{ mr: 1 }}>
          <ArrowBackIcon sx={mirrorInRtl} />
        </IconButton>
        <span style={{ flex: 1 }} />
        {layout !== 'phone' ? (
          <Tooltip title={t('edit_book')}>
            <IconButton
              component={Link}
              to={paths.bookEdit(id)}
              aria-label={t('edit_book')}
              data-testid="edit-button"
            >
              <EditIcon />
            </IconButton>
          </Tooltip>
        ) : null}
        <IconButton
          edge="end"
          aria-label={t('bookshelf_more_actions')}
          aria-haspopup="menu"
          aria-controls={anchor ? menuId : undefined}
          aria-expanded={anchor ? true : undefined}
          data-testid="book-menu-button"
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <MoreVertIcon />
        </IconButton>
        <Menu
          id={menuId}
          anchorEl={anchor}
          open={anchor !== null}
          onClose={close}
          slotProps={{
            transition: {
              onExited: () => {
                if (pending.current !== null) {
                  setConfirm(pending.current);
                  setConfirmOpen(true);
                  pending.current = null;
                }
              },
            },
          }}
        >
          {items.map((item) => {
            const itemId = `book-menu-${item.id}`;
            const to = LINKS[item.id]?.(id);
            if (to !== undefined) {
              return (
                <MenuItem
                  key={item.id}
                  component={Link}
                  to={to}
                  data-testid={itemId}
                  onClick={close}
                >
                  <ListItemText>{t(item.label)}</ListItemText>
                </MenuItem>
              );
            }
            return (
              <MenuItem
                key={item.id}
                data-testid={itemId}
                onClick={() => {
                  pending.current = item.id as Confirm;
                  close();
                }}
              >
                <ListItemText>{t(item.label)}</ListItemText>
              </MenuItem>
            );
          })}
        </Menu>
        <Dialog
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          aria-labelledby={questionId}
          data-testid="confirm-dialog"
        >
          <DialogTitle id={questionId} sx={{ fontSize: '1.125rem' }}>
            {t(CONFIRM_QUESTION[confirm])}
          </DialogTitle>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button
              variant="outlined"
              autoFocus={confirm === 'delete' || confirm === 'delete-permanently'}
              onClick={() => setConfirmOpen(false)}
              data-testid="confirm-no"
            >
              {t('no')}
            </Button>
            <Button
              variant="contained"
              autoFocus={confirm === 'restore'}
              onClick={() => {
                setConfirmOpen(false);
                onConfirm(confirm);
              }}
              data-testid="confirm-yes"
            >
              {t('yes')}
            </Button>
          </DialogActions>
        </Dialog>
      </Toolbar>
    </AppBar>
  );
}
