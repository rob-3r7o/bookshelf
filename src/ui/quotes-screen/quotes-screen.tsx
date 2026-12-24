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
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { t } from '../../core/i18n/en';
import { allQuotes, searchQuotes } from '../../logic/quotes';
import { useLibrary } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { QuoteText } from '../common/quote-text';

const QUERY_PARAM = 'q';
const MAX_QUERY = 99;
/** Shown at first, and added by "Show more". */
const PAGE = 50;

export function QuotesScreen() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState((params.get(QUERY_PARAM) ?? '').slice(0, MAX_QUERY));
  const [shown, setShown] = useState(PAGE);
  const input = useRef<HTMLInputElement>(null);
  const books = useLibrary((s) => s.books);
  const ready = useLibrary((s) => s.status === 'ready');
  const query = useDeferredValue(text);
  const all = useMemo(() => allQuotes(books), [books]);
  const found = useMemo(() => searchQuotes(all, query), [all, query]);

  // The search is in the address, so that Back from a book returns to it.
  useEffect(() => {
    const timer = setTimeout(
      () => setParams(text === '' ? {} : { [QUERY_PARAM]: text }, { replace: true }),
      200,
    );
    return () => clearTimeout(timer);
  }, [text, setParams]);

  const search = (next: string) => {
    setText(next.slice(0, MAX_QUERY));
    setShown(PAGE);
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
                          onClick={() => {
                            search('');
                            input.current?.focus();
                          }}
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
            <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1 }}>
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
              <Button onClick={() => setShown(shown + PAGE)} sx={{ mt: 1 }}>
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
