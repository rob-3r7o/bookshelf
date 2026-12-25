// The books that the reader has marked "Not interested", the latest first, each to be suggested
// again. No Dart counterpart.
import { Box, Button, Typography } from '@mui/material';
import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router';
import { td } from '../../core/i18n/discover';
import { t } from '../../core/i18n/en';
import type { HiddenBook } from '../../logic/discover/contract';
import { useDiscoverPrefs } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { isolate } from '../common/rtl';
import { focusAfterUndo, focusOrTitle } from './card-focus';
import { pageSx } from './page-sx';
import { useSuggestionActions } from './use-suggestion-actions';

/** Up to 2000 are kept: they are shown in parts. */
const AT_ONCE = 100;

export function HiddenBooksScreen() {
  const hidden = useDiscoverPrefs((s) => s.hidden);
  const books = useMemo(() => [...hidden].reverse(), [hidden]);
  const actions = useSuggestionActions();
  const [most, setMost] = useState(AT_ONCE);
  const list = useRef<HTMLUListElement>(null);
  const buttonOf = (key: string) =>
    list.current?.querySelector<HTMLElement>(`[data-hidden="${CSS.escape(key)}"] button`) ?? null;

  const showAgain = (book: HiddenBook, button: HTMLElement) => {
    const row = button.closest('li');
    const neighbour = row?.nextElementSibling ?? row?.previousElementSibling;
    flushSync(() => actions.show(book, () => focusAfterUndo(() => buttonOf(book.key))));
    focusOrTitle(neighbour?.querySelector('button'));
  };
  return (
    <Box sx={pageSx}>
      <ScreenAppBar
        title={td('bookshelf_discover_hidden_title')}
        back="always"
        backFallback={paths.discover}
      />
      <Box sx={{ maxWidth: 760, mx: 'auto', px: 'var(--edge)', pt: 1, pb: 6 }}>
        <Typography sx={{ mb: 2 }} data-testid="hidden-intro">
          {td(
            books.length === 0
              ? 'bookshelf_discover_hidden_empty'
              : 'bookshelf_discover_hidden_intro',
          )}
        </Typography>
        {books.length === 0 ? (
          <Button component={Link} to={paths.discover} variant="outlined">
            {td('bookshelf_discover_back_to_discover')}
          </Button>
        ) : (
          <Typography sx={{ fontSize: '0.875rem', mb: 0.5 }} color="text.secondary">
            {td('bookshelf_discover_hidden_count', [books.length])}
          </Typography>
        )}
        <Box component="ul" role="list" ref={list} sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {books.slice(0, most).map((book) => (
            <Box
              component="li"
              key={book.key}
              data-hidden={book.key}
              data-testid="hidden-book"
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                columnGap: 2,
                py: 1,
                borderBottom: 1,
                borderColor: 'divider',
              }}
            >
              <Box sx={{ flex: '1 1 14rem', minWidth: 0, overflowWrap: 'anywhere' }}>
                <Typography
                  component={Link}
                  to={paths.discoverBook(book.key)}
                  sx={{
                    color: 'inherit',
                    fontWeight: 700,
                    textDecoration: 'none',
                    '&:hover': { textDecoration: 'underline' },
                  }}
                >
                  <bdi>{book.title}</bdi>
                </Typography>
                <Typography sx={{ fontSize: '0.875rem' }} color="text.secondary">
                  <bdi>{book.author}</bdi>
                </Typography>
              </Box>
              <Button
                aria-label={td('bookshelf_discover_show_again_of', [isolate(book.title)])}
                onClick={(event) => showAgain(book, event.currentTarget)}
              >
                {td('bookshelf_discover_show_again')}
              </Button>
            </Box>
          ))}
        </Box>
        {books.length > most ? (
          <Button
            sx={{ mt: 2 }}
            onClick={() => {
              // The first of the new ones, for whoever goes on by keyboard: the button may be gone.
              flushSync(() => setMost(most + AT_ONCE));
              focusOrTitle(list.current?.querySelectorAll('a')[most]);
            }}
          >
            {t('bookshelf_quotes_show_more')}
          </Button>
        ) : null}
      </Box>
    </Box>
  );
}
