// Port of lib/ui/search_ol_editions_screen/widgets/book_card_ol_edition.dart: one edition as a
// card that is one button ("choose this edition"). With a cover: the `b/id/<id>-M.jpg` image, the
// publisher and the publish date under it. Without: a tinted box with the title, the pages and
// the publish date, and the publisher under it.
// Deviations: the card is a real button (focus ring, Enter/Space), its name is the title plus the
// visible details, a cover that fails to load turns the card into the no-cover form (the date
// stays under it, so the card keeps its height), and an edition without a title says so (Dart crashed on it, plans/phase-3.md decision 9).
import { alpha, Box, ButtonBase, Typography } from '@mui/material';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import { t } from '../../core/i18n/en';
import { firstUsableCoverId } from '../../logic/open-library/map-book';
import type { OLEditionResult } from '../../model/ol-edition-result';
import { OL_COVERS_BASE_URL } from '../search-ol-screen/search-cover-url';

export interface BookCardOlEditionProps {
  edition: OLEditionResult;
  /** Position in the shown list, for the focus targets (`data-edition-index`). */
  index: number;
  onChoose: () => void;
}

const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};

const clampLines = (lines: number) => ({
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: lines,
  overflow: 'hidden',
});

export function BookCardOlEdition({ edition, index, onChoose }: BookCardOlEditionProps) {
  const [coverFailed, setCoverFailed] = useState(false);
  const coverId = firstUsableCoverId(edition.covers);
  const showCover = coverId !== null && !coverFailed;
  const title = edition.title?.trim() ? edition.title : t('bookshelf_editions_untitled');
  const publisher = edition.publishers?.[0] ?? '';
  const date = edition.publishDate ?? '';
  const pages = edition.numberOfPages;
  // By the cover id, not by `showCover`: a cover that fails to load must not change the card's
  // height, or everything below moves (a click on "Load more" in that moment was lost).
  const dateBelow = coverId !== null && date !== '';

  return (
    <ButtonBase
      onClick={onChoose}
      data-testid="ol-edition"
      data-edition-index={index}
      focusRipple
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        textAlign: 'start',
        width: '100%',
        minWidth: 0,
        height: '100%',
        p: 0.75,
        gap: 0.5,
        boxSizing: 'border-box',
        borderRadius: 3,
        border: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
        overflowWrap: 'anywhere',
      }}
    >
      {/* The name of the button: the title even when the picture stands for it. */}
      {showCover ? <span style={visuallyHidden}>{title}</span> : null}
      <Box
        sx={{
          aspectRatio: '2 / 3',
          width: '100%',
          borderRadius: 2,
          overflow: 'hidden',
          // The coverless tint is Dart's `primaryContainer.withAlpha(80)`.
          bgcolor: (theme) =>
            showCover ? theme.palette.action.hover : alpha(theme.palette.primary.main, 0.16),
          display: 'flex',
        }}
      >
        {showCover ? (
          <img
            src={`${OL_COVERS_BASE_URL}/b/id/${coverId}-M.jpg`}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setCoverFailed(true)}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        ) : (
          <Box
            sx={{
              p: 1.25,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 1,
              minWidth: 0,
              width: '100%',
              minHeight: 0,
            }}
          >
            <Typography
              component="span"
              dir="auto"
              sx={{ fontSize: '0.875rem', minHeight: 0, textAlign: 'left', ...clampLines(20) }}
            >
              {title}
            </Typography>
            <Box component="span" sx={{ display: 'block' }}>
              {pages !== null ? (
                <Typography component="span" sx={{ display: 'block', fontSize: '0.75rem' }}>
                  {`${pages} ${t('pages_lowercase')}`}
                </Typography>
              ) : null}
              {date !== '' && !dateBelow ? (
                <Typography component="span" sx={{ display: 'block', fontSize: '0.875rem' }}>
                  {date}
                </Typography>
              ) : null}
            </Box>
          </Box>
        )}
      </Box>
      {publisher !== '' ? (
        <Typography
          component="span"
          dir="auto"
          color="text.secondary"
          sx={{
            fontSize: '0.6875rem',
            px: 0.5,
            textAlign: showCover ? 'center' : 'left',
            ...clampLines(2),
          }}
        >
          {publisher}
        </Typography>
      ) : null}
      {dateBelow ? (
        <Typography
          component="span"
          dir="auto"
          sx={{
            fontSize: '0.8125rem',
            px: 0.5,
            textAlign: showCover ? 'center' : 'left',
            pb: 0.25,
            ...clampLines(1),
          }}
        >
          {date}
        </Typography>
      ) : null}
    </ButtonBase>
  );
}
