// "Which book is this cover for?" (plans/phase-11.md decision 9): a picture shared by another app, and
// what it can go to: the form that is open or was not finished, books without a cover, any other book, a
// new one. Shown on a page of its own (share-cover-screen.tsx) or over the window that has the library
// already (share-cover-dialog.tsx). Choosing opens the form, which takes the picture by its token and
// opens the crop editor on it (add-book-screen/use-shared-cover.ts). No Dart counterpart.
import AddIcon from '@mui/icons-material/Add';
import ClearIcon from '@mui/icons-material/Clear';
import EditNoteIcon from '@mui/icons-material/EditNote';
import SearchIcon from '@mui/icons-material/Search';
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  InputAdornment,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  TextField,
  Typography,
} from '@mui/material';
import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useStore } from 'zustand';
import { normalizeForSearch } from '../../core/helpers/helpers';
import { t } from '../../core/i18n/en';
import { ts } from '../../core/i18n/share-cover';
import { hasUnsaved } from '../../logic/unfinished/keep-form';
import type { Offer } from '../../logic/unfinished/unfinished-store';
import type { Book } from '../../model/book';
import { deletePicture, readPicture } from '../../resources/shared-pictures';
import { useAppStores, useLibrary } from '../app-shell/app-stores';
import { paths, unfinishedFormPath, type SharedCoverArrival } from '../app-shell/routes';
import { useSnackbar } from '../app-shell/snackbar-context';
import type { ContinuedArrival } from '../app-shell/use-unfinished-book';
import { BookCover } from '../books-screen/book-cover';
import { focusSx } from '../settings-screen/waiting-sx';
import { searchBooks } from '../search-page/search-books';
import { ShareCoverProblem } from './share-cover-problem';

const FIRST_ROWS = 5;
const MORE_ROWS = 20;
const SEARCH_MAX_LENGTH = 99;

/** The picture and whether there is a book to continue; null while either is looked for. */
function useArrived(token: string): { picture: Blob | null } | null {
  const { unfinished } = useAppStores();
  const looked = useStore(unfinished, (s) => s.looked);
  const [arrived, setArrived] = useState<{ picture: Blob | null } | null>(null);
  useEffect(() => {
    let live = true;
    const read = readPicture(token).catch((error: unknown) => {
      console.error('The shared picture could not be read', error);
      return null;
    });
    void Promise.all([read, looked]).then(([picture]) => live && setArrived({ picture }));
    return () => {
      live = false;
    };
  }, [token, looked]);
  return arrived;
}

function Preview({ picture }: { picture: Blob }) {
  const url = useMemo(() => URL.createObjectURL(picture), [picture]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <Box
      component="img"
      src={url}
      alt={ts('bookshelf_share_cover_picture')}
      data-testid="shared-picture"
      sx={{
        display: 'block',
        // Its place from the start: nothing moves when it is there.
        height: 'min(26dvh, 180px)',
        width: '100%',
        objectFit: 'contain',
        mb: 1,
      }}
    />
  );
}

function Row({
  icon,
  title,
  detail,
  onClick,
  testId,
}: {
  icon?: ReactNode;
  title: string;
  detail?: string;
  onClick: () => void;
  testId: string;
}) {
  return (
    <ListItem disablePadding>
      <ListItemButton onClick={onClick} data-testid={testId} sx={[focusSx, { minHeight: 56 }]}>
        <ListItemIcon sx={{ minWidth: 56 }}>{icon}</ListItemIcon>
        <ListItemText
          primary={title}
          secondary={detail}
          slotProps={{ primary: { dir: 'auto' }, secondary: { dir: 'auto' } }}
          sx={{ overflowWrap: 'anywhere', '& *': { textAlign: 'start' } }}
        />
      </ListItemButton>
    </ListItem>
  );
}

/** Some of the books, and a button for more. */
function BookRows({
  books,
  query = '',
  label,
  onChoose,
}: {
  books: readonly Book[];
  /** Another one begins with the first rows again; a row that stays keeps the focus. */
  query?: string;
  label: { 'aria-label': string } | { 'aria-labelledby': string };
  onChoose: (book: Book) => void;
}) {
  const [limit, setLimit] = useState(FIRST_ROWS);
  const [limitFor, setLimitFor] = useState(query);
  if (limitFor !== query) {
    setLimitFor(query);
    setLimit(FIRST_ROWS);
  }
  const list = useRef<HTMLUListElement>(null);
  // The button can go away when it is used; the first of the new books comes next.
  useEffect(() => {
    if (limit === FIRST_ROWS) return;
    list.current?.querySelectorAll<HTMLElement>('[role=button]')[limit - MORE_ROWS]?.focus();
  }, [limit]);
  return (
    <>
      <List ref={list} disablePadding {...label}>
        {books.slice(0, limit).map((book) => (
          <Row
            key={book.id}
            icon={<BookCover id={book.id!} hasCover={book.hasCover} width={32} height={48} />}
            title={book.title}
            detail={
              book.hasCover
                ? `${book.author} · ${ts('bookshelf_share_cover_has_one')}`
                : book.author
            }
            onClick={() => onChoose(book)}
            testId="share-cover-book"
          />
        ))}
      </List>
      {books.length > limit ? (
        <Button onClick={() => setLimit(limit + MORE_ROWS)} data-testid="share-cover-more">
          {ts('bookshelf_share_cover_more')}
        </Button>
      ) : null}
    </>
  );
}

export function ShareCoverChoice({
  token,
  isPage = false,
  onCancel,
}: {
  token: string;
  /** It has a page of its own, whose place in the history the form takes. */
  isPage?: boolean;
  /** The picture is deleted already. */
  onCancel: () => void;
}) {
  const stores = useAppStores();
  const navigate = useNavigate();
  const location = useLocation();
  const { notify } = useSnackbar();
  const arrived = useArrived(token);
  const isReady = useLibrary((s) => s.status !== 'loading' && s.status !== 'idle');
  const books = useLibrary((s) => s.books);
  const offers = useStore(stores.unfinished, (s) => s.offers);
  const openForm = useStore(stores.unfinished, (s) => s.openForm);
  const [text, setText] = useState('');
  const query = useDeferredValue(text);
  const field = useRef<HTMLInputElement>(null);
  const missingId = useId();

  const here = location.pathname + location.search;
  // The book that the open form is about is that form: its page is not opened over it.
  const others = useMemo(
    () => (openForm ? books.filter((book) => paths.bookEdit(book.id!) !== here) : books),
    [books, openForm, here],
  );
  const missing = useMemo(
    () =>
      others
        .filter((book) => !book.hasCover)
        // The one that was just added is the likeliest.
        .sort((a, b) => b.dateAdded.epochMs - a.dateAdded.epochMs || b.id! - a.id!),
    [others],
  );
  const found = useMemo(() => searchBooks(others, query), [others, query]);

  if (arrived === null || !isReady)
    return (
      <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress aria-label={t('bookshelf_loading')} />
      </Box>
    );
  if (arrived.picture === null) return <ShareCoverProblem problem="gone" />;

  /** Opens a form with the picture. Unsaved changes on this page ask first, as they always do. */
  const open = (path: string, state?: ContinuedArrival) => {
    const arrival: SharedCoverArrival = { sharedCover: token };
    const isHere = path === here;
    void navigate(path, {
      replace: isPage || isHere,
      // The state of a form that goes on also says which form it is.
      state: { ...(isHere ? (location.state as object | null) : null), ...state, ...arrival },
    });
  };
  const goOn = async (offer: Offer) => {
    try {
      const next = await offer.resume();
      if (next) open(unfinishedFormPath(next.form), { continued: next.id });
    } catch (error) {
      console.error('The unfinished book could not be opened', error);
      notify(t('bookshelf_load_failed'), { replace: true });
    }
  };
  const cancel = () => {
    deletePicture(token);
    onCancel();
  };
  const clear = () => {
    setText('');
    field.current?.focus();
  };

  const formBook = openForm?.getState().draft;
  // One that was taken could not be given back if the open form is not left after all.
  const canGoOn = !(openForm && hasUnsaved(openForm.getState()));
  const unfinished = canGoOn ? offers : [];
  const isSearching = normalizeForSearch(query) !== '';
  const titleOf = (book: Book) => book.title.trim() || ts('bookshelf_share_cover_no_title');

  return (
    <Box data-testid="share-cover-choice" sx={{ px: 1.5, pb: 2 }}>
      {/* Too long for the bar of a phone with large text; a dialog has it as its title. */}
      {isPage ? (
        <Typography variant="h6" component="h2" sx={{ px: 2, pb: 1, overflowWrap: 'anywhere' }}>
          {ts('bookshelf_share_cover_title')}
        </Typography>
      ) : null}
      <Preview picture={arrived.picture} />
      {unfinished.length > 0 || formBook ? (
        <List disablePadding sx={{ mb: 1 }}>
          {unfinished.map((offer) => (
            <Row
              key={offer.form.token}
              icon={<EditNoteIcon color="primary" />}
              title={titleOf(offer.form.book)}
              detail={ts('bookshelf_share_cover_unfinished')}
              onClick={() => void goOn(offer)}
              testId="share-cover-unfinished"
            />
          ))}
          {formBook ? (
            <Row
              icon={<EditNoteIcon color="primary" />}
              title={titleOf(formBook)}
              detail={ts('bookshelf_share_cover_open_form')}
              onClick={() => open(here)}
              testId="share-cover-open-form"
            />
          ) : null}
        </List>
      ) : null}
      {missing.length > 0 ? (
        <Box component="section" sx={{ mb: 2 }}>
          <Typography id={missingId} variant="subtitle1" component="h3" sx={{ px: 2, pt: 1 }}>
            {ts('bookshelf_share_cover_missing')}
          </Typography>
          <BookRows
            books={missing}
            label={{ 'aria-labelledby': missingId }}
            onChoose={(book) => open(paths.bookEdit(book.id!))}
          />
        </Box>
      ) : null}
      {others.length > 0 ? (
        <Box component="section" sx={{ mb: 1 }}>
          <TextField
            fullWidth
            inputRef={field}
            value={text}
            onChange={(event) => setText(event.target.value.slice(0, SEARCH_MAX_LENGTH))}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || text === '') return;
              event.stopPropagation(); // the dialog stays
              clear();
            }}
            placeholder={t('search_in_books')}
            slotProps={{
              htmlInput: {
                'aria-label': t('search_in_books'),
                maxLength: SEARCH_MAX_LENGTH,
                enterKeyHint: 'search',
                autoComplete: 'off',
                'data-testid': 'share-cover-search',
              },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon />
                  </InputAdornment>
                ),
                endAdornment:
                  text !== '' ? (
                    <InputAdornment position="end">
                      <IconButton
                        edge="end"
                        aria-label={t('bookshelf_aria_clear_field')}
                        onClick={clear}
                      >
                        <ClearIcon />
                      </IconButton>
                    </InputAdornment>
                  ) : null,
              },
            }}
          />
          <Typography
            role="status"
            variant="body2"
            color="text.secondary"
            sx={{ px: 2, pt: isSearching ? 1 : 0 }}
          >
            {!isSearching
              ? ''
              : found.length === 0
                ? t('bookshelf_no_books_found')
                : t('bookshelf_book_count', [found.length])}
          </Typography>
          <BookRows
            books={found}
            query={query}
            label={{ 'aria-label': t('bookshelf_search_results') }}
            onChoose={(book) => open(paths.bookEdit(book.id!))}
          />
        </Box>
      ) : null}
      {/* Where a new book is being entered, that is the open form. */}
      {openForm && here === paths.bookNew ? null : (
        <List disablePadding>
          <Row
            icon={<AddIcon color="primary" />}
            title={ts('bookshelf_share_cover_new')}
            onClick={() => open(paths.bookNew)}
            testId="share-cover-new"
          />
        </List>
      )}
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
        <Button onClick={cancel} sx={focusSx} data-testid="share-cover-cancel">
          {t('cancel')}
        </Button>
      </Box>
    </Box>
  );
}
