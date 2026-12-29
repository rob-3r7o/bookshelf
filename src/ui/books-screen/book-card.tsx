// Port of lib/ui/books_screen/widgets/book_card_list.dart,
// lib/ui/books_screen/widgets/book_card_list_compact.dart,
// lib/ui/books_screen/widgets/book_card_grid.dart and
// lib/ui/books_screen/widgets/book_card_grid_detailed.dart: the four cards as one component with
// a `variant` (the sort attribute logic is in src/logic/sort/sort-attribute.ts).
//
// Interaction model (plans/phase-2.md contract 10): each card holds one real link to the book
// (an empty anchor stretched over the card, named by the title, so Enter, middle click and "open
// in new tab" work), plus, while books are chosen, a checkbox and, in the list variants, tag chips that link to
// the similar-books screen. The collection owns the click/keyboard logic and passes handlers in.
import FavoriteIcon from '@mui/icons-material/Favorite';
import HeadphonesIcon from '@mui/icons-material/Headphones';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import StarIcon from '@mui/icons-material/Star';
import TabletMacIcon from '@mui/icons-material/TabletMac';
import { Box, Checkbox, Chip, Rating, Typography } from '@mui/material';
import { memo, type KeyboardEvent, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { BookFormat } from '../../core/constants/enums/book-format';
import { BookStatus } from '../../core/constants/enums/book-status';
import { DisplayType } from '../../core/constants/enums/display-type';
import { RatingType } from '../../core/constants/enums/rating-type';
import type { SortType } from '../../core/constants/enums/sort-type';
import { removeDiacritics } from '../../core/helpers/helpers';
import { formatDate, formatDateTime } from '../../core/i18n/dates';
import { t, type StringKey } from '../../core/i18n/en';
import type { DisplaySettings } from '../../logic/cubit/display-cubit';
import { sortAttribute, type SortAttribute } from '../../logic/sort/sort-attribute';
import { TAG_SEPARATOR, type Book } from '../../model/book';
import { paths } from '../app-shell/routes';
import { BookCover } from './book-cover';
import { ratingLabels } from '../common/rating-labels';
import { ProgressLine } from '../common/progress-line';
import { seriesText } from '../common/series-text';

export interface BookCardHandlers {
  /** Click on the card's link; the collection decides between opening and selecting. */
  onLinkClick(event: MouseEvent<HTMLAnchorElement>, book: Book): void;
  onLinkKeyDown(event: KeyboardEvent<HTMLAnchorElement>, book: Book): void;
  /** The checkbox; `range` is true with Shift held. */
  onToggle(book: Book, range: boolean): void;
  onFocusCard(id: number): void;
}

export interface BookCardProps extends BookCardHandlers {
  book: Book;
  variant: DisplayType;
  display: DisplaySettings;
  ratingType: RatingType;
  /** Sort type of the list the book belongs to (decides the extra value on list cards). */
  sortType: SortType;
  selected: boolean;
  /** Books are being chosen: the card has a checkbox, and a press anywhere on it chooses it. */
  selectionActive: boolean;
  /** The card that holds the roving tab stop of the collection. */
  tabStop: boolean;
  /** Tag chip of this tag is shown as the current one (similar-books screen). */
  selectedTag?: string;
}

const ATTRIBUTE_LABELS: Record<SortAttribute['kind'], StringKey | null> = {
  pages: null,
  startDate: 'started_on_date',
  finishDate: 'finished_on_date',
  dateAdded: 'added_on',
  dateModified: 'modified_on',
  publicationYear: 'enter_publication_year',
};

function attributeText(attr: SortAttribute): string {
  switch (attr.kind) {
    case 'pages':
      return `${attr.value} ${t('pages_lowercase')}`;
    case 'startDate':
    case 'finishDate':
      return formatDate(attr.value);
    case 'dateAdded':
    case 'dateModified':
      return formatDateTime(attr.value);
    case 'publicationYear':
      return String(attr.value);
  }
}

function SortAttributeView({ attr }: { attr: SortAttribute }) {
  const label = ATTRIBUTE_LABELS[attr.kind];
  const text = <bdi>{attributeText(attr)}</bdi>;
  if (label === null) return <Typography variant="body2">{text}</Typography>;
  return (
    <Box sx={{ textAlign: 'right', ml: 'auto' }}>
      <Typography sx={{ fontSize: '0.75rem' }}>{t(label)}</Typography>
      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 'bold' }}>{text}</Typography>
    </Box>
  );
}

function FormatIcon({ format, size }: { format: BookFormat; size: number }) {
  const sx = { fontSize: size, color: 'primary.main' };
  switch (format) {
    case BookFormat.audiobook:
      return <HeadphonesIcon sx={sx} titleAccess={t('book_format_audiobook')} />;
    case BookFormat.ebook:
      return <TabletMacIcon sx={sx} titleAccess={t('book_format_ebook')} />;
    case BookFormat.hardcover:
      return <MenuBookIcon sx={sx} titleAccess={t('book_format_hardcover')} />;
    default:
      return <MenuBookIcon sx={sx} titleAccess={t('book_format_paperback')} />;
  }
}

/** Stored ratings are 0..50; shown as 0..5 in half steps (Dart `rating / 10`). */
function RatingView({
  rating,
  type,
  size,
}: {
  rating: number | null;
  type: RatingType;
  size: number;
}) {
  const stars = rating === null ? 0 : rating / 10;
  if (type === RatingType.number) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }} data-testid="rating-number">
        <Typography variant="body2">{rating === null ? '0' : stars.toFixed(1)}</Typography>
        <StarIcon sx={{ fontSize: size - 2, color: 'primary.main' }} />
      </Box>
    );
  }
  return (
    <Rating
      {...ratingLabels()}
      value={stars}
      precision={0.5}
      readOnly
      sx={{ fontSize: size + 2, color: 'primary.main' }}
      emptyIcon={<StarIcon fontSize="inherit" sx={{ color: 'action.disabledBackground' }} />}
    />
  );
}

function sortedTags(book: Book): string[] {
  if (book.tags === null) return [];
  const key = (s: string) => removeDiacritics(s.toLowerCase());
  return book.tags.split(TAG_SEPARATOR).sort((a, b) => {
    const [ka, kb] = [key(a), key(b)];
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

function TagChips({
  book,
  selectedTag,
  choosing,
  focusable,
}: {
  book: Book;
  /** A press on a tag then chooses its book, like the rest of the card. */
  choosing: boolean;
  selectedTag?: string;
  focusable: boolean;
}) {
  const tags = sortedTags(book);
  if (tags.length === 0) return null;
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 0.75,
        mt: 0.5,
        position: 'relative',
        zIndex: 2,
        pointerEvents: choosing ? 'none' : undefined,
      }}
    >
      {tags.map((tag, i) => (
        <Chip
          key={`${i}:${tag}`}
          label={tag}
          size="small"
          clickable={!choosing && tag !== selectedTag}
          component={choosing || tag === selectedTag ? 'div' : Link}
          {...(choosing || tag === selectedTag
            ? {}
            : { to: paths.similar('tag', tag), tabIndex: focusable ? 0 : -1 })}
          color={tag === selectedTag ? 'primary' : 'default'}
          variant={tag === selectedTag ? 'filled' : 'outlined'}
          sx={{ maxWidth: '100%' }}
        />
      ))}
    </Box>
  );
}

const publisherLine = (book: Book): string | null =>
  book.publisher !== null || book.publicationYear !== null
    ? `${book.publisher ?? ''}${book.publisher !== null && book.publicationYear !== null ? ', ' : ''}${book.publicationYear ?? ''}`
    : null;

// For the texts that are cut off, which take their direction from their words (`dir="auto"`, so
// that the cut is at their end) and stay on the app's side: the style plugin makes this "right".
const uiSide = { textAlign: 'left' } as const;

const clamp = (lines: number) => ({
  display: '-webkit-box',
  WebkitLineClamp: lines,
  WebkitBoxOrient: 'vertical' as const,
  overflow: 'hidden',
  overflowWrap: 'anywhere' as const,
  ...uiSide,
});

function BookCardImpl(props: BookCardProps) {
  const { book, variant, display, selected, selectionActive } = props;
  const isGrid = variant === DisplayType.grid || variant === DisplayType.detailedGrid;
  const id = book.id!;

  const link = (
    <Box
      component={Link}
      to={paths.book(id)}
      aria-label={book.title}
      tabIndex={props.tabStop ? 0 : -1}
      data-book-link={id}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => props.onLinkClick(e, book)}
      onKeyDown={(e: KeyboardEvent<HTMLAnchorElement>) => props.onLinkKeyDown(e, book)}
      onFocus={() => props.onFocusCard(id)}
      sx={{
        position: 'absolute',
        inset: 0,
        zIndex: 1,
        borderRadius: 'inherit',
        outlineOffset: -2,
        '&:focus-visible': { outline: '3px solid', outlineColor: 'primary.main' },
      }}
    />
  );

  const checkbox = selectionActive ? (
    <Checkbox
      size="small"
      checked={selected}
      tabIndex={-1}
      slotProps={{ input: { 'aria-label': t('bookshelf_select_book', [book.title]) } }}
      onClick={(e) => {
        e.stopPropagation();
        props.onToggle(book, e.shiftKey);
      }}
      onChange={() => undefined}
      sx={{
        position: 'absolute',
        top: 2,
        left: 2,
        zIndex: 3,
        bgcolor: 'background.paper',
        borderRadius: '50%',
        p: 0.25,
      }}
    />
  ) : null;

  const rootSx = {
    position: 'relative',
    borderRadius: variant === DisplayType.list ? '12px' : '8px',
    overflow: isGrid ? 'hidden' : 'visible',
    bgcolor: selected && !isGrid ? 'secondary.light' : 'background.paper',
    border: '1px solid',
    borderColor: selected ? 'primary.main' : 'divider',
    ...(selected && isGrid ? { borderWidth: 3 } : {}),
    height: isGrid ? '100%' : undefined,
  } as const;

  if (!isGrid) {
    const compact = variant === DisplayType.compactList;
    const coverW = compact ? 60 : 85;
    const attr =
      !compact && display.sortAttributesOnList ? sortAttribute(book, props.sortType) : null;
    const publisher = publisherLine(book);
    return (
      <Box sx={rootSx} data-selected={selected} data-testid="book-card" data-book-id={id}>
        {link}
        {checkbox}
        <Box sx={{ display: 'flex', gap: book.hasCover ? 2 : 0, p: compact ? 1 : 1.25 }}>
          {book.hasCover ? (
            <BookCover id={id} hasCover width={coverW} height={coverW * 1.5} />
          ) : null}
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
              <Typography
                component="h2"
                sx={{
                  flex: 1,
                  fontSize: compact ? '0.875rem' : '0.9375rem',
                  fontWeight: 'bold',
                  overflowWrap: 'anywhere',
                }}
              >
                <bdi>{book.title}</bdi>
              </Typography>
              {book.favourite ? (
                <FavoriteIcon
                  sx={{ fontSize: compact ? '0.875rem' : '0.9375rem', color: 'primary.main' }}
                  titleAccess={t('bookshelf_aria_favourite')}
                />
              ) : null}
              {display.bookFormatOnList ? (
                <FormatIcon format={book.bookFormat} size={compact ? 14 : 15} />
              ) : null}
            </Box>
            {book.subtitle ? (
              <Typography
                dir="auto"
                color="text.secondary"
                sx={{ fontSize: compact ? '0.75rem' : '0.8125rem', ...clamp(2) }}
              >
                {book.subtitle}
              </Typography>
            ) : null}
            <Typography
              sx={{
                fontSize: compact ? '0.8125rem' : '0.875rem',
                opacity: 0.8,
                overflowWrap: 'anywhere',
              }}
            >
              <bdi>{book.author}</bdi>
            </Typography>
            {book.series !== null ? (
              <Typography
                color="text.secondary"
                sx={{ fontSize: compact ? '0.6875rem' : '0.75rem', overflowWrap: 'anywhere' }}
              >
                <bdi>{seriesText(book)}</bdi>
              </Typography>
            ) : null}
            {publisher !== null ? (
              <Typography
                color="text.secondary"
                sx={{ fontSize: compact ? '0.6875rem' : '0.75rem', overflowWrap: 'anywhere' }}
              >
                <bdi>{publisher}</bdi>
              </Typography>
            ) : null}
            {book.status === BookStatus.inProgress ? <ProgressLine book={book} small /> : null}
            {book.status === BookStatus.read || attr ? (
              <Box
                sx={{
                  display: 'flex',
                  // Large text: a long date goes below the stars, not out of the card.
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  columnGap: 1,
                  mt: 0.5,
                }}
              >
                {book.status === BookStatus.read ? (
                  <RatingView
                    rating={book.rating}
                    type={props.ratingType}
                    size={compact ? 16 : 18}
                  />
                ) : (
                  <span />
                )}
                {attr ? <SortAttributeView attr={attr} /> : null}
              </Box>
            ) : null}
            {!compact && display.tagsOnList ? (
              <TagChips
                book={book}
                selectedTag={props.selectedTag}
                choosing={selectionActive}
                focusable={props.tabStop}
              />
            ) : null}
          </Box>
        </Box>
      </Box>
    );
  }

  const detailed = variant === DisplayType.detailedGrid;
  const titleOver = !detailed || display.showTitleOverCover;
  return (
    <Box
      sx={{ ...rootSx, display: 'flex', flexDirection: 'column' }}
      data-selected={selected}
      data-testid="book-card"
      data-book-id={id}
    >
      {link}
      {checkbox}
      <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {book.hasCover ? (
          <BookCover id={id} hasCover width="100%" height="100%" radius={0} />
        ) : (
          <Box
            sx={{
              position: 'absolute',
              inset: 0,
              bgcolor: detailed ? 'primary.main' : 'secondary.main',
              opacity: detailed ? 0.2 : 0.35,
            }}
          />
        )}
        {!book.hasCover && !detailed ? (
          <Box
            sx={{
              position: 'absolute',
              inset: 0,
              p: 1.25,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
            }}
          >
            <Typography dir="auto" sx={{ fontSize: '0.9375rem', fontWeight: 'bold', ...clamp(5) }}>
              {book.title}
            </Typography>
            {book.subtitle ? (
              <Typography dir="auto" sx={{ fontSize: '0.8125rem', ...clamp(1) }}>
                {book.subtitle}
              </Typography>
            ) : null}
            <Typography dir="auto" sx={{ fontSize: '0.8125rem', ...clamp(2) }}>
              {book.author}
            </Typography>
          </Box>
        ) : null}
        {detailed && display.showTitleOverCover ? (
          <Box
            sx={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              px: 1,
              pt: 2,
              pb: 0.75,
              color: '#fff',
              background:
                'linear-gradient(to bottom, rgba(0,0,0,0.06), rgba(0,0,0,0.4) 10%, rgba(0,0,0,0.6) 40%, rgba(0,0,0,0.86))',
            }}
          >
            <Typography dir="auto" sx={{ fontSize: '0.75rem', fontWeight: 'bold', ...clamp(3) }}>
              {book.title}
            </Typography>
            {book.subtitle ? (
              <Typography dir="auto" sx={{ fontSize: '0.625rem', ...clamp(2) }}>
                {book.subtitle}
              </Typography>
            ) : null}
          </Box>
        ) : null}
      </Box>
      {detailed && !titleOver ? (
        <Box sx={{ px: 0.75, py: 0.5 }}>
          <Typography dir="auto" noWrap sx={{ fontSize: '0.75rem', fontWeight: 'bold', ...uiSide }}>
            {book.title}
          </Typography>
          <Typography dir="auto" noWrap sx={{ fontSize: '0.75rem', ...uiSide }}>
            {book.author}
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
}

export const BookCard = memo(BookCardImpl);
