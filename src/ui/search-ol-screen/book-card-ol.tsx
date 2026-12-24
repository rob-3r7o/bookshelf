// Port of lib/ui/search_ol_screen/widgets/book_card_ol.dart: one search result with its cover
// (`b/olid/<cover_edition_key>-M.jpg`), title, subtitle, authors, three figures and the two
// actions. Only the buttons act (Dart: the card body does nothing).
// Deviations (plans/phase-3.md decision 9): the year shows whenever it exists (Dart hid it unless
// the median pages existed), missing figures leave no gap, and the cover is a plain lazy `<img>`
// that falls back to the "No cover" box when it fails.
import { Box, Button, Typography } from '@mui/material';
import { useId, useState } from 'react';
import { t } from '../../core/i18n/en';
import type { OLSearchResultDoc } from '../../model/ol-search-result';
import { searchCoverUrl } from './search-cover-url';

export interface BookCardOlProps {
  doc: OLSearchResultDoc;
  /** Present only when the doc has edition keys and a work id. */
  onChooseEdition?: () => void;
  onAddBook: () => void;
  /** Index of the card, for the focus target after a search (`data-result-index`). */
  index: number;
}

function Figure({ value, label }: { value: number; label: string }) {
  return (
    <Box>
      <Typography
        component="div"
        sx={{ fontSize: '0.875rem', fontWeight: 'bold', letterSpacing: 1 }}
      >
        {value}
      </Typography>
      <Typography component="div" sx={{ fontSize: '0.75rem', letterSpacing: 1 }}>
        {label}
      </Typography>
    </Box>
  );
}

export function BookCardOl({ doc, onChooseEdition, onAddBook, index }: BookCardOlProps) {
  const titleId = useId();
  const coverUrl = searchCoverUrl(doc);
  const [coverFailed, setCoverFailed] = useState(false);
  const editions = doc.editionKey?.length ?? 0;
  const authors = (doc.authorName ?? []).join(', ');
  const title = doc.title ?? '';

  return (
    <Box
      component="article"
      aria-labelledby={titleId}
      data-testid="ol-result"
      sx={{
        display: 'flex',
        gap: 1.5,
        p: 1.5,
        height: '100%',
        boxSizing: 'border-box',
        border: 1,
        borderColor: 'divider',
        borderRadius: 3,
        bgcolor: 'background.paper',
      }}
    >
      <Box
        sx={{
          flex: 'none',
          width: { xs: 88, sm: 120 },
          alignSelf: 'flex-start',
          aspectRatio: '2 / 3',
          borderRadius: 2,
          overflow: 'hidden',
          bgcolor: 'action.hover',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {coverUrl !== null && !coverFailed ? (
          <img
            src={coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setCoverFailed(true)}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        ) : (
          <Typography variant="caption" color="text.secondary" sx={{ p: 0.5, textAlign: 'center' }}>
            {t('no_cover')}
          </Typography>
        )}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Typography
          id={titleId}
          component="h2"
          // Focus target after a search (first result): not a tab stop.
          tabIndex={-1}
          data-result-index={index}
          sx={{
            fontSize: '0.9375rem',
            fontWeight: 'bold',
            overflowWrap: 'anywhere',
            outline: 'none',
          }}
        >
          <bdi>{title}</bdi>
        </Typography>
        {doc.subtitle ? (
          <Typography sx={{ fontSize: '0.8125rem', overflowWrap: 'anywhere' }}>
            <bdi>{doc.subtitle}</bdi>
          </Typography>
        ) : null}
        {authors !== '' ? (
          <Typography sx={{ fontSize: '0.875rem', overflowWrap: 'anywhere' }}>
            <bdi>{authors}</bdi>
          </Typography>
        ) : null}
        {editions > 0 || doc.medianPages !== null || doc.firstPublishYear !== null ? (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.5, mt: 0.5 }}>
            {editions > 0 ? <Figure value={editions} label={t('editions_lowercase')} /> : null}
            {doc.medianPages !== null ? (
              <Figure value={doc.medianPages} label={t('pages_lowercase')} />
            ) : null}
            {doc.firstPublishYear !== null ? (
              <Figure value={doc.firstPublishYear} label={t('published_lowercase')} />
            ) : null}
          </Box>
        ) : null}
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            gap: 1,
            mt: 'auto',
            pt: 1,
          }}
        >
          {onChooseEdition && editions > 0 ? (
            <Button
              variant="outlined"
              color="secondary"
              aria-describedby={titleId}
              onClick={onChooseEdition}
              sx={{ minHeight: 40 }}
            >
              {t('choose_edition')}
            </Button>
          ) : null}
          <Button
            variant="contained"
            aria-describedby={titleId}
            onClick={onAddBook}
            sx={{ minHeight: 40 }}
          >
            {t('add_book')}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}
