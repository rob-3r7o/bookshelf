// Port of lib/ui/search_page/search_page.dart: an autofocused field (99 characters) and the books
// whose title, subtitle or author contain the text, as list cards.
// Deviations (decision 5): the page starts empty (Dart showed the previous results), a query that
// normalizes to empty finds nothing, results are filtered in memory from the library store (so
// edits, deletes and restores show up at once) after a 150 ms debounce. Added: the query is kept
// in `?q=` (replace), so Back from a book returns to the same results.
import ClearIcon from '@mui/icons-material/Clear';
import SearchIcon from '@mui/icons-material/Search';
import { Box, IconButton, InputAdornment, TextField, Typography } from '@mui/material';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router';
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

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const urlQuery = (params.get(QUERY_PARAM) ?? '').slice(0, SEARCH_MAX_LENGTH);
  const [text, setText] = useState(urlQuery);
  const [query, setQuery] = useState(urlQuery);
  const input = useRef<HTMLInputElement>(null);
  // The query the field and the URL last agreed on: a URL change that differs from it did not
  // come from this page (link, Back, Forward) and replaces the field; one that equals it is our
  // own write coming back.
  const synced = useRef(urlQuery);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  // Route -> field: navigation between two search URLs while the page stays mounted.
  useEffect(() => {
    if (urlQuery === synced.current) return;
    synced.current = urlQuery;
    setText(urlQuery);
    setQuery(urlQuery);
  }, [urlQuery]);

  // Field -> route: the settled query goes into the URL, without adding history entries. Runs on
  // query changes only, so it never writes an old query over a URL that just changed.
  // React Router gives a new `setParams` whenever the URL changes; reading it through a ref keeps
  // this effect from re-running (with the old query) on exactly that change.
  const setParamsRef = useRef(setParams);
  useLayoutEffect(() => {
    setParamsRef.current = setParams; // layout effects run before the effect below
  }, [setParams]);
  useEffect(() => {
    if (query === synced.current) return;
    synced.current = query;
    setParamsRef.current(query === '' ? {} : { [QUERY_PARAM]: query }, { replace: true });
  }, [query]);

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
        focusKey="search"
        empty={null}
      />
    </>
  );
}
