// Port of lib/ui/search_page/search_page.dart: an autofocused field (99 characters) and the books
// whose title, subtitle or author contain the text, as list cards.
// Deviations (decision 5): the page starts empty (Dart showed the previous results), a query that
// normalizes to empty finds nothing, results are filtered in memory from the library store (so
// edits, deletes and restores show up at once) after a 150 ms debounce. Added: the query is kept
// in `?q=` (replace), so Back from a book returns to the same results.
import ClearIcon from '@mui/icons-material/Clear';
import SearchIcon from '@mui/icons-material/Search';
import { Box, IconButton, InputAdornment, TextField, Typography } from '@mui/material';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { UNSAFE_DataRouterContext, useLocation, useSearchParams } from 'react-router';
import { DisplayType } from '../../core/constants/enums/display-type';
import { normalizeForSearch } from '../../core/helpers/helpers';
import { t } from '../../core/i18n/en';
import { useLibrary } from '../app-shell/app-stores';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { BookCollection } from '../books-screen/book-collection';
import { searchBooks } from './search-books';
import { ss } from './strings';

export const SEARCH_MAX_LENGTH = 99;
export const SEARCH_DEBOUNCE_MS = 150;
const QUERY_PARAM = 'q';
const WRITE_ID = 'bookshelfSearchWrite';

function writeIdOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null) return null;
  const id = (state as Record<string, unknown>)[WRITE_ID];
  return typeof id === 'string' ? id : null;
}

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  // The data router itself: React Router renders navigations in a transition, so a commit of
  // this page (a debounce settling) can run while the router has already moved on. Its state
  // tells whether the rendered location is still the current one.
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  const urlQuery = (params.get(QUERY_PARAM) ?? '').slice(0, SEARCH_MAX_LENGTH);
  const [text, setText] = useState(urlQuery);
  const [query, setQuery] = useState(urlQuery);
  const input = useRef<HTMLInputElement>(null);

  // Synchronization between the field and `?q=`. Every navigation has its own location key, so
  // Back/Forward between two entries with the same query is still a navigation.
  // - `lastKey`: the location this page has processed.
  // - `ownWrite`: the id of the replace this page made, carried in the location state: only the
  //   location with that id is ours (another one with the same query is an outside navigation).
  // - `synced`: the query the field and the URL last agreed on.
  // - `externalThisCommit`: an outside navigation was applied in this commit, so a query that
  //   settled in the same commit (a debounce firing together with the navigation) is stale and
  //   must not be written over the new URL.
  const lastKey = useRef(location.key);
  const ownWrite = useRef<string | null>(null);
  const synced = useRef(urlQuery);
  const externalThisCommit = useRef(false);
  const setParamsRef = useRef(setParams);
  useLayoutEffect(() => {
    setParamsRef.current = setParams; // layout effects run before the effects below
  }, [setParams]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  // Route -> field: a link, Back or Forward while the page stays mounted replaces the field and
  // the results; setting `text` also restarts (so cancels) a pending debounce.
  useEffect(() => {
    if (location.key === lastKey.current) return;
    lastKey.current = location.key;
    // Our own replace only if the URL carries exactly what we wrote: an outside navigation that
    // superseded it before React rendered it is an outside navigation.
    const own = ownWrite.current !== null && writeIdOf(location.state) === ownWrite.current;
    ownWrite.current = null;
    if (own) {
      writeQuery.current(); // a query that settled while our write was in flight
      return;
    }
    externalThisCommit.current = true;
    synced.current = urlQuery;
    setText(urlQuery);
    setQuery(urlQuery);
  }, [location.key, location.state, urlQuery]);

  // Field -> route: the settled query goes into the URL, without adding history entries.
  const queryRef = useRef(query);
  const writeQuery = useRef(() => {
    const q = queryRef.current;
    if (q === synced.current) return;
    // A navigation the page has not rendered yet wins: it will replace the field when it lands. So
    // does one to a page whose code is still loading: this would call it off.
    const now = routerRef.current?.state;
    if (now && (now.location.key !== lastKey.current || now.navigation.state !== 'idle')) return;
    synced.current = q;
    // Unique across mounts and reloads: history entries keep their state.
    const id = crypto.randomUUID();
    ownWrite.current = id;
    setParamsRef.current(q === '' ? {} : { [QUERY_PARAM]: q }, {
      replace: true,
      state: { [WRITE_ID]: id },
    });
  });
  const routerRef = useRef(router);
  useLayoutEffect(() => {
    queryRef.current = query;
    routerRef.current = router;
  }, [query, router]);
  useEffect(() => {
    if (externalThisCommit.current) return;
    writeQuery.current();
  }, [query]);

  // Last effect of every commit: the outside-navigation mark lasts one commit only.
  useEffect(() => {
    externalThisCommit.current = false;
  });

  const books = useLibrary((s) => s.books);
  const results = useMemo(() => searchBooks(books, query), [books, query]);
  const searching = normalizeForSearch(query) !== '';

  const clear = () => {
    setText('');
    setQuery('');
    input.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && text !== '') {
      event.stopPropagation();
      clear();
    }
  };

  return (
    <>
      <ScreenAppBar title={t('search_in_books')} back="always" />
      <Box data-testid="route-search" sx={{ maxWidth: 960, mx: 'auto', px: 1.5, pt: 1.5 }}>
        <TextField
          fullWidth
          autoFocus
          inputRef={input}
          value={text}
          onChange={(event) => setText(event.target.value.slice(0, SEARCH_MAX_LENGTH))}
          onKeyDown={onKeyDown}
          placeholder={t('search_in_books')}
          slotProps={{
            htmlInput: {
              'aria-label': t('search_in_books'),
              maxLength: SEARCH_MAX_LENGTH,
              enterKeyHint: 'search',
              autoComplete: 'off',
              'data-testid': 'search-input',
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
          aria-label={ss('resultsLabel')}
          variant="body2"
          color="text.secondary"
          data-testid="search-status"
          sx={{ py: 1.5, minHeight: 20 }}
        >
          {searching
            ? results.length === 0
              ? ss('noResults')
              : t('bookshelf_book_count', [results.length])
            : ''}
        </Typography>
      </Box>
      <BookCollection
        books={results}
        displayType={DisplayType.list}
        focusKey={`search:${normalizeForSearch(query)}`}
        empty={null}
      />
    </>
  );
}
