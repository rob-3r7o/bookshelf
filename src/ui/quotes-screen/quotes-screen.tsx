// Every quote of the library, the newest first, with a search (plans/phase-9.md contract 6).
import ClearIcon from '@mui/icons-material/Clear';
import SearchIcon from '@mui/icons-material/Search';
import {
  Box,
  Button,
  IconButton,
  InputAdornment,
  Link as MuiLink,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLocation, useNavigation, useSearchParams } from 'react-router';
import { t } from '../../core/i18n/en';
import { allQuotes, searchQuotes } from '../../logic/quotes';
import { useLibrary } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { focusAfter } from '../common/focus-after';
import { QuoteText } from '../common/quote-text';

const QUERY_PARAM = 'q';
const MAX_QUERY = 99;
/** Shown at first, and added by "Show more". */
const PAGE = 50;

/** How many were shown on this visit of the page: kept with it in the history. */
function shownBefore(state: unknown): number {
  const shown = (state as { quotesShown?: unknown } | null)?.quotesShown;
  return typeof shown === 'number' ? shown : PAGE;
}

export function QuotesScreen() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState((params.get(QUERY_PARAM) ?? '').slice(0, MAX_QUERY));
  const location = useLocation();
  const [shown, setShown] = useState(() => shownBefore(location.state));
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const books = useLibrary((s) => s.books);
  const ready = useLibrary((s) => s.status === 'ready');
  const query = useDeferredValue(text);
  const all = useMemo(() => allQuotes(books), [books]);
  const found = useMemo(() => searchQuotes(all, query), [all, query]);

  // The search is in the address, so that Back from a book returns to it, and to the same place of
  // a long list. Not while another page is on its way: that would call it off.
  const leaving = useNavigation().state !== 'idle';
  useEffect(() => {
    if (leaving) return undefined;
    const timer = setTimeout(
      () =>
        setParams(text === '' ? {} : { [QUERY_PARAM]: text }, {
          replace: true,
          state: { quotesShown: shown },
        }),
      200,
    );
    return () => clearTimeout(timer);
  }, [text, shown, leaving, setParams]);

  const search = (next: string) => {
    setText(next.slice(0, MAX_QUERY));
    setShown(PAGE);
  };
  const clear = () => {
    search('');
    input.current?.focus();
  };
  const showMore = (event: MouseEvent) => {
    flushSync(() => setShown(shown + PAGE));
    // The button goes away with the last ones: on to the first that it added.
    if (found.length <= shown + PAGE) focusAfter(event, list.current?.querySelectorAll('a')[shown]);
  };

  return (
    <>
      <ScreenAppBar title={t('bookshelf_quotes')} back="always" />
      <Box data-testid="route-quotes" sx={{ maxWidth: 960, mx: 'auto', p: 1.5, pb: 6 }}>
        {all.length > 0 ? (
          <>
            <TextField
              fullWidth
              inputRef={input}
              value={text}
              onChange={(event) => search(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && text !== '') {
                  event.stopPropagation();
                  clear();
                }
              }}
              placeholder={t('bookshelf_quotes_search')}
              slotProps={{
                htmlInput: {
                  'aria-label': t('bookshelf_quotes_search'),
                  maxLength: MAX_QUERY,
                  enterKeyHint: 'search',
                  autoComplete: 'off',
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
            <Typography role="status" variant="body2" color="text.secondary" sx={{ py: 1.5 }}>
              {found.length === 0
                ? t('bookshelf_quotes_not_found')
                : t('bookshelf_quotes_count', [found.length])}
            </Typography>
            <Box
              component="ul"
              ref={list}
              sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1 }}
            >
              {found.slice(0, shown).map(({ book, quote, key }) => (
                <Paper
                  key={key}
                  component="li"
                  variant="outlined"
                  data-testid="quote"
                  sx={{ p: 2, borderRadius: 3, minWidth: 0 }}
                >
                  <QuoteText quote={quote} />
                  <Typography variant="body2" sx={{ mt: 1, overflowWrap: 'anywhere' }}>
                    <MuiLink component={Link} to={paths.book(book.id!)} underline="hover">
                      <bdi>{book.title}</bdi> — <bdi>{book.author}</bdi>
                    </MuiLink>
                  </Typography>
                </Paper>
              ))}
            </Box>
            {found.length > shown ? (
              <Button onClick={showMore} sx={{ mt: 1 }}>
                {t('bookshelf_quotes_show_more')}
              </Button>
            ) : null}
          </>
        ) : ready ? (
          <Typography sx={{ p: 4, textAlign: 'center' }} data-testid="quotes-empty">
            {t('bookshelf_quotes_empty')}
          </Typography>
        ) : null}
      </Box>
    </>
  );
}
