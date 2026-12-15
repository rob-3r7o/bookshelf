// Placeholder for lib/ui/home_screen/home_screen.dart until the books-list tasks (P2-6 to P2-8):
// the app bar, the four list tabs with the `?list=` handling of contract 6, the add button and a
// book count. The real lists replace the body below the tabs.
import AddIcon from '@mui/icons-material/Add';
import { Box, Fab, Tab, Tabs, Typography } from '@mui/material';
import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { BookStatus } from '../../core/constants/enums/book-status';
import { t, type StringKey } from '../../core/i18n/en';
import {
  useAppStores,
  useBookListsOrder,
  useBooksTabIndex,
  useLibrary,
} from '../app-shell/app-stores';
import { BOTTOM_NAV_HEIGHT } from '../app-shell/navigation';
import { LIST_PARAM, listSlug, paths, resolveActiveList } from '../app-shell/routes';
import { useLayout } from '../app-shell/use-layout';
import { HomeAppBar } from './home-app-bar';

const LIST_LABELS: Record<BookStatus, StringKey> = {
  [BookStatus.read]: 'books_finished',
  [BookStatus.inProgress]: 'books_in_progress',
  [BookStatus.forLater]: 'books_for_later',
  [BookStatus.unfinished]: 'books_unfinished',
};

export function HomeScreen() {
  const layout = useLayout();
  const [params, setParams] = useSearchParams();
  const order = useBookListsOrder((s) => s.order);
  const tabIndex = useBooksTabIndex((s) => s.index);
  const { tabIndex: tabStore } = useAppStores();
  const lists = useLibrary((s) => s.lists);
  const total = useLibrary((s) => s.books.length);
  const status = useLibrary((s) => s.status);

  const active = resolveActiveList(params.get(LIST_PARAM), order, tabIndex);

  // A `?list=` on load wins over the stored tab: bring the stored tab in line with it.
  useEffect(() => {
    const index = order.indexOf(active);
    if (index >= 0 && index !== tabStore.getState().index) tabStore.getState().setTabIndex(index);
  }, [active, order, tabStore]);

  const selectList = (next: BookStatus) => {
    tabStore.getState().setTabIndex(Math.max(0, order.indexOf(next)));
    // Tab changes replace the query, so Back does not step through tabs.
    setParams({ [LIST_PARAM]: listSlug(next) }, { replace: true });
  };

  return (
    <>
      <HomeAppBar />
      <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Tabs
          value={active}
          onChange={(_, value: BookStatus) => selectList(value)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
        >
          {order.map((s) => (
            <Tab
              key={s}
              value={s}
              label={`${t(LIST_LABELS[s])} (${lists[s].length})`}
              id={`list-tab-${listSlug(s)}`}
            />
          ))}
        </Tabs>
      </Box>
      <Box sx={{ p: 3 }} role="tabpanel" aria-labelledby={`list-tab-${listSlug(active)}`}>
        {status === 'ready' ? (
          <Typography data-testid="book-count">{t('bookshelf_book_count', [total])}</Typography>
        ) : null}
        <Typography sx={{ mt: 1 }}>{t('bookshelf_screen_pending')}</Typography>
      </Box>
      <Fab
        color="primary"
        component={Link}
        to={paths.bookNew}
        aria-label={t('add_book')}
        sx={{
          position: 'fixed',
          right: 16,
          bottom: layout === 'phone' ? BOTTOM_NAV_HEIGHT + 16 : 24,
        }}
      >
        <AddIcon />
      </Fab>
    </>
  );
}
