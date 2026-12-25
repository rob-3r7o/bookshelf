// What the pages of Discover say when there is nothing to show yet, or not enough: loading, offline,
// failed, no book for these filters, nothing known of the reader. No Dart counterpart.
import { Box, Button, Card, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { BookStatus } from '../../core/constants/enums/book-status';
import { td, type DiscoverKey } from '../../core/i18n/discover';
import { t } from '../../core/i18n/en';
import type { DiscoverFilters } from '../../logic/discover/contract';
import {
  activeKinds,
  NO_FILTERS,
  withoutKind,
  type FilterKind,
} from '../../logic/discover/filter-params';
import { homePath, openLibrarySearchPath, paths } from '../app-shell/routes';
import { InlineBanner } from '../common/inline-banner';
import { useOnline } from '../common/use-online';
import { focusOrTitle } from './card-focus';
import { cardsSx } from './cards-sx';
import { FILTER_BUTTON } from './filter-bar';
import { srOnly } from './sr-only';
import { nothingText } from './suggestion-text';

const blank = {
  bgcolor: 'action.hover',
  borderRadius: '6px',
} as const;

/** Cards without books, as large as the real ones, so that nothing moves when these come. */
export function BlankCards({
  wide,
  count,
  hasReason = true,
}: {
  wide: boolean;
  count: number;
  hasReason?: boolean;
}) {
  return (
    <>
      {Array.from({ length: count }, (_, i) =>
        wide ? (
          <li key={i} className="card wide">
            <div className={hasReason ? 'large' : 'large bare'}>
              {hasReason ? (
                <div className="reason">
                  <Box sx={{ ...blank, width: '70%', height: '0.875rem' }} />
                </div>
              ) : null}
              <div className="cover">
                <Box sx={{ ...blank, aspectRatio: '2 / 3' }} />
              </div>
              <div className="about">
                <Box sx={{ ...blank, width: '85%', height: '1.125rem' }} />
                <Box sx={{ ...blank, width: '55%', height: '0.875rem', mt: '4px' }} />
              </div>
              <div className="actions">
                <Box sx={{ ...blank, width: '8rem', height: '2.75rem', borderRadius: '12px' }} />
              </div>
            </div>
          </li>
        ) : (
          <li key={i} className="card small">
            <div className="cover">
              <Box sx={{ ...blank, aspectRatio: '2 / 3' }} />
            </div>
            <Box sx={{ ...blank, width: '80%', height: '0.875rem' }} />
            <Box sx={{ ...blank, width: '55%', height: '0.75rem', mt: '6px' }} />
          </li>
        ),
      )}
    </>
  );
}

const blankRow = {
  display: 'flex',
  gap: '12px',
  listStyle: 'none',
  m: 0,
  px: 'var(--edge)',
  py: '6px',
  overflow: 'hidden',
  '& > li': { flex: 'none' },
  '& > .small': { width: 'clamp(7.25rem, 30vw, 9.25rem)' },
  '& > .wide': { width: 'min(21.5rem, 88vw)' },
} as const;

/** The page before its first books: a shelf "For you" and two others. */
export function BlankFeed() {
  return (
    <Box data-testid="discover-loading">
      <Box role="status" sx={srOnly}>
        {td('bookshelf_discover_loading')}
      </Box>
      <Box
        aria-hidden="true"
        sx={{
          animation: 'discover-waiting 1.6s ease-in-out infinite alternate',
          '@keyframes discover-waiting': { from: { opacity: 1 }, to: { opacity: 0.55 } },
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        }}
      >
        {[true, false, false].map((wide, i) => (
          <Box key={i} sx={{ pt: 3 }}>
            <Box sx={{ px: 'var(--edge)', mb: 1 }}>
              <Box sx={{ ...blank, width: '9rem', height: '1.5rem' }} />
              <Box sx={{ ...blank, width: '14rem', maxWidth: '70%', height: '1rem', mt: '6px' }} />
            </Box>
            <Box component="ul" sx={[blankRow, cardsSx]}>
              <BlankCards wide={wide} count={wide ? 6 : 12} />
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

/** There is no catalogue: neither on the device nor to be had. */
export function NoCatalogue({ onRetry }: { onRetry: () => void }) {
  const online = useOnline();
  return (
    <Box role="alert" sx={{ px: 'var(--edge)', pt: 2, maxWidth: 720 }}>
      <InlineBanner
        severity={online ? 'error' : 'info'}
        // The message goes while it is tried: the focus waits at the title of the page.
        onRetry={() => {
          focusOrTitle(null);
          onRetry();
        }}
        data-testid="discover-failed"
      >
        {td(online ? 'bookshelf_discover_failed' : 'bookshelf_discover_offline')}
      </InlineBanner>
    </Box>
  );
}

const RELAX: Readonly<Record<FilterKind, DiscoverKey>> = {
  genre: 'bookshelf_discover_relax_genre',
  length: 'bookshelf_discover_relax_length',
  years: 'bookshelf_discover_relax_years',
  authors: 'bookshelf_discover_relax_authors',
};

/** Says which of the filters to give up: only those without which there are books. */
export function NothingFound({
  filters,
  onChange,
  hasBooks,
}: {
  filters: DiscoverFilters;
  onChange: (filters: DiscoverFilters) => void;
  hasBooks: (filters: DiscoverFilters) => Promise<boolean>;
}) {
  const [found, setFound] = useState<readonly FilterKind[]>([]);
  useEffect(() => {
    let isCurrent = true;
    const kinds = activeKinds(filters);
    if (kinds.length > 1)
      Promise.all(kinds.map((kind) => hasBooks(withoutKind(filters, kind)))).then(
        (has) => {
          if (isCurrent) setFound(kinds.filter((_, i) => has[i]));
        },
        () => undefined, // then only "clear all" helps
      );
    return () => {
      isCurrent = false;
    };
  }, [filters, hasBooks]);
  const isFiltered = activeKinds(filters).length > 0;
  // The button pressed goes away with the message: the focus goes to the one of all the filters.
  const change = (next: DiscoverFilters) => {
    document.getElementById(FILTER_BUTTON)?.focus();
    onChange(next);
  };
  return (
    <Box
      data-testid="discover-nothing"
      sx={{ px: 'var(--edge)', pt: 6, pb: 3, textAlign: 'center' }}
    >
      <Typography sx={{ mb: 2 }}>{nothingText(filters)}</Typography>
      {found.length === 0 ? null : (
        <Typography sx={{ mb: 1, fontSize: '0.875rem' }} color="text.secondary">
          {td('bookshelf_discover_relax')}
        </Typography>
      )}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 1,
          justifyContent: 'center',
          '& .MuiButton-root': { minHeight: 44 },
        }}
      >
        {found.map((kind) => (
          <Button key={kind} variant="outlined" onClick={() => change(withoutKind(filters, kind))}>
            {td(RELAX[kind])}
          </Button>
        ))}
        {isFiltered ? (
          <Button onClick={() => change(NO_FILTERS)}>{t('bookshelf_clear_filters')}</Button>
        ) : null}
      </Box>
    </Box>
  );
}

/** Nothing is known of the reader's taste yet: what to do about it. */
export function StartCard({ isEmpty }: { isEmpty: boolean }) {
  return (
    <Box sx={{ px: 'var(--edge)', pt: 2 }}>
      <Card
        component="section"
        variant="outlined"
        aria-labelledby="discover-start"
        data-testid="discover-start"
        sx={{
          p: { xs: 2.5, sm: 3 },
          border: 0,
          bgcolor: 'secondary.light',
          color: 'text.primary',
        }}
      >
        <Typography
          id="discover-start"
          component="h2"
          sx={{ fontSize: '1.25rem', fontWeight: 700, mb: 1 }}
        >
          {td(
            isEmpty
              ? 'bookshelf_discover_start_empty_title'
              : 'bookshelf_discover_start_unknown_title',
          )}
        </Typography>
        <Typography sx={{ mb: 2, maxWidth: 640 }}>
          {td(isEmpty ? 'bookshelf_discover_start_empty' : 'bookshelf_discover_start_unknown')}
        </Typography>
        <Box
          sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, '& .MuiButton-root': { minHeight: 44 } }}
        >
          {isEmpty ? null : (
            <Button component={Link} to={homePath(BookStatus.read)} variant="contained">
              {td('bookshelf_discover_start_rate')}
            </Button>
          )}
          <Button
            component={Link}
            to={openLibrarySearchPath()}
            variant={isEmpty ? 'contained' : 'outlined'}
          >
            {td('bookshelf_discover_start_add')}
          </Button>
          <Button
            component={Link}
            to={paths.settingsBackup}
            state={{ focus: 'goodreads' }}
            variant="outlined"
          >
            {td('bookshelf_discover_start_import')}
          </Button>
        </Box>
      </Card>
    </Box>
  );
}
