// Port of lib/ui/search_ol_editions_screen/widgets/ol_editions_grid.dart: the grid of edition
// cards and what follows it ("Load more" with the scroll sentinel, or the failure of the last
// page). Dart's grid pages by itself; here the screen owns the store and passes the pieces in.
import { Box, Button, CircularProgress } from '@mui/material';
import type { RefObject } from 'react';
import { t } from '../../core/i18n/en';
import type { OlFailure } from '../../logic/open-library/types';
import type { OLEditionResult } from '../../model/ol-edition-result';
import { InlineBanner } from '../common/inline-banner';
import { olFailureKey } from '../common/ol-failure-text';
import { BookCardOlEdition } from './book-card-ol-edition';

export function OlEditionsGrid({
  editions,
  listRef,
  onChoose,
}: {
  editions: readonly OLEditionResult[];
  listRef: RefObject<HTMLUListElement | null>;
  onChoose: (edition: OLEditionResult) => void;
}) {
  return (
    <Box
      component="ul"
      ref={listRef}
      tabIndex={-1}
      aria-label={t('bookshelf_editions_list')}
      sx={{
        listStyle: 'none',
        m: 0,
        p: 0,
        display: 'grid',
        gap: 1.5,
        // 2 columns on a phone (a card is at least 150 px), more as the page widens (page max 960).
        gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
      }}
    >
      {editions.map((edition, index) => (
        <li key={`${edition.key ?? ''}#${index}`} style={{ minWidth: 0 }}>
          <BookCardOlEdition edition={edition} index={index} onChoose={() => onChoose(edition)} />
        </li>
      ))}
    </Box>
  );
}

/** After the cards: "Load more" (with the scroll sentinel), or the failure of the last page. */
export function OlEditionsFooter({
  bannerRef,
  buttonRef,
  sentinelRef,
  showButton,
  loadingMore,
  failure,
  onLoadMore,
  onRetry,
}: {
  bannerRef: RefObject<HTMLDivElement | null>;
  buttonRef: RefObject<HTMLButtonElement | null>;
  sentinelRef: RefObject<HTMLDivElement | null>;
  showButton: boolean;
  loadingMore: boolean;
  failure: OlFailure | null;
  onLoadMore: () => void;
  onRetry: () => void;
}) {
  if (failure !== null) {
    return (
      <Box sx={{ mt: 2 }}>
        <InlineBanner ref={bannerRef} data-testid="ol-editions-more-error" onRetry={onRetry}>
          {t(olFailureKey(failure))}
        </InlineBanner>
      </Box>
    );
  }
  if (!showButton) return null;
  return (
    <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <Button
        ref={buttonRef}
        variant="outlined"
        // `aria-disabled`, not `disabled`: a disabled button drops keyboard focus mid-load.
        aria-disabled={loadingMore}
        onClick={onLoadMore}
        data-testid="ol-editions-load-more"
        startIcon={loadingMore ? <CircularProgress size={16} /> : undefined}
        sx={{ minHeight: 40 }}
      >
        {loadingMore ? t('bookshelf_ol_loading_more') : t('bookshelf_ol_load_more')}
      </Button>
      <div ref={sentinelRef} aria-hidden="true" style={{ height: 1, width: 1 }} />
    </Box>
  );
}
