// Port of lib/ui/home_screen/widgets/sort_bottom_sheet.dart, lib/ui/books_screen/widgets/tag_filter_chip.dart and
// lib/ui/books_screen/widgets/year_filter_chip.dart: sort and filter controls of the CURRENT list. Every control applies at
// once (no Apply button) and the sheet stays open, so the list behind it updates live. The
// chip selection rules are in src/logic/sort/chip-selection.ts, the sort options per list in
// sort-options.ts. Drawer on phones, dialog from 600 px, side panel from 1200 px (ResponsiveSheet).
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import {
  Box,
  Button,
  Chip,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { useId } from 'react';
import { BookFormat } from '../../../core/constants/enums/book-format';
import { BookStatus } from '../../../core/constants/enums/book-status';
import { SortType } from '../../../core/constants/enums/sort-type';
import { t, type StringKey } from '../../../core/i18n/en';
import {
  buildTagChips,
  buildYearChips,
  toggleChip,
  type ChipStrip as ChipStripData,
} from '../../../logic/sort/chip-selection';
import { sortOptionsFor } from '../../../logic/sort/sort-options';
import type { ListKind } from '../../../logic/sort/sort-state';
import { useAppStores, useLibrary, useSort } from '../../app-shell/app-stores';
import { ResponsiveSheet } from '../../app-shell/responsive-sheet';

const SORT_LABELS: Record<SortType, StringKey> = {
  [SortType.byTitle]: 'title',
  [SortType.byAuthor]: 'author',
  [SortType.byRating]: 'rating',
  [SortType.byPages]: 'pages_uppercase',
  [SortType.byStartDate]: 'start_date',
  [SortType.byFinishDate]: 'finish_date',
  [SortType.byPublisher]: 'publisher',
  [SortType.byPublicationYear]: 'enter_publication_year',
  [SortType.byDateAdded]: 'date_added',
  [SortType.byDateModified]: 'date_modified',
};

const FORMAT_LABELS: [BookFormat, StringKey][] = [
  [BookFormat.paperback, 'book_format_paperback_plural'],
  [BookFormat.hardcover, 'book_format_hardcover_plural'],
  [BookFormat.ebook, 'book_format_ebook_plural'],
  [BookFormat.audiobook, 'book_format_audiobook_plural'],
];

const ALL_FORMATS = 'all';

function ChipStrip({
  label,
  strip,
  onToggle,
  onToggleAll,
  testId,
}: {
  label: string;
  strip: ChipStripData;
  onToggle: (value: string, selected: boolean) => void;
  onToggleAll: () => void;
  testId: string;
}) {
  const id = useId();
  return (
    <Box component="section" aria-labelledby={id} data-testid={testId}>
      <Typography id={id} component="h3" sx={{ fontSize: '0.875rem', fontWeight: 'bold', mb: 1 }}>
        {label}
      </Typography>
      <Box role="group" aria-labelledby={id} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <Chip
          label={t('select_all')}
          clickable
          aria-pressed={strip.allSelected}
          color={strip.allSelected ? 'primary' : 'default'}
          variant={strip.allSelected ? 'filled' : 'outlined'}
          onClick={onToggleAll}
        />
        {strip.chips.map((chip) => (
          <Chip
            key={chip.value}
            label={chip.value}
            clickable
            aria-pressed={chip.selected}
            color={chip.selected ? 'primary' : 'default'}
            variant={chip.selected ? 'filled' : 'outlined'}
            sx={{ maxWidth: '100%' }}
            onClick={() => onToggle(chip.value, !chip.selected)}
          />
        ))}
      </Box>
    </Box>
  );
}

export function SortFilterSheet({
  open,
  onClose,
  listKind,
}: {
  open: boolean;
  onClose: () => void;
  listKind: ListKind;
}) {
  const { sort } = useAppStores();
  const state = useSort(listKind, (s) => s.state);
  const libraryTags = useLibrary((s) => s.tags);
  const libraryYears = useLibrary((s) => s.finishedYears);
  const actions = sort[listKind].getState();
  const options = sortOptionsFor(listKind);
  const isRead = listKind === BookStatus.read;

  const years = buildYearChips(libraryYears, state.years);
  const tags = buildTagChips(libraryTags, state.tags);
  const showYears = isRead && years.chips.length > 0;
  const showTags = tags.chips.length > 0;

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={t('sort_filter')}
      sidePanel
      maxWidth="sm"
      data-testid="sort-filter-sheet"
    >
      <Stack spacing={2.5} sx={{ pt: 1, pb: 1 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <TextField
            select
            fullWidth
            size="small"
            label={t('sort_by')}
            value={options.includes(state.sortType) ? state.sortType : options[0]}
            onChange={(e) => actions.changeSortType(Number(e.target.value) as SortType)}
          >
            {options.map((type) => (
              <MenuItem key={type} value={type}>
                {t(SORT_LABELS[type])}
              </MenuItem>
            ))}
          </TextField>
          <Tooltip
            title={state.isAsc ? t('bookshelf_sort_ascending') : t('bookshelf_sort_descending')}
          >
            <IconButton
              aria-label={`${t('bookshelf_aria_sort_direction')}: ${
                state.isAsc ? t('bookshelf_sort_ascending') : t('bookshelf_sort_descending')
              }`}
              onClick={() => actions.toggleOrder()}
            >
              {state.isAsc ? <ArrowUpwardIcon /> : <ArrowDownwardIcon />}
            </IconButton>
          </Tooltip>
        </Stack>

        <FormControlLabel
          control={
            <Switch
              checked={state.ignoreArticles}
              onChange={(e) => actions.changeIgnoreArticles(e.target.checked)}
            />
          }
          label={t('ignore_leading_articles')}
        />

        {isRead ? (
          <FormControlLabel
            control={
              <Switch
                checked={state.onlyFavourite}
                onChange={(e) => actions.changeOnlyFavourite(e.target.checked)}
              />
            }
            label={t('only_favourite')}
          />
        ) : null}

        <TextField
          select
          fullWidth
          size="small"
          label={t('filter_by_book_format')}
          value={state.bookType === null ? ALL_FORMATS : String(state.bookType)}
          onChange={(e) =>
            actions.changeBookType(
              e.target.value === ALL_FORMATS ? null : (Number(e.target.value) as BookFormat),
            )
          }
        >
          <MenuItem value={ALL_FORMATS}>{t('book_format_all')}</MenuItem>
          {FORMAT_LABELS.map(([format, label]) => (
            <MenuItem key={format} value={String(format)}>
              {t(label)}
            </MenuItem>
          ))}
        </TextField>

        {showYears ? (
          <ChipStrip
            label={t('filter_by_finish_year')}
            strip={years}
            testId="year-chips"
            onToggle={(value, selected) =>
              actions.changeYears(toggleChip(state.years, value, selected))
            }
            onToggleAll={() => actions.changeYears(years.toggleAllResult)}
          />
        ) : null}

        {showTags ? (
          <>
            <ChipStrip
              label={t('filter_by_tags')}
              strip={tags}
              testId="tag-chips"
              onToggle={(value, selected) =>
                actions.changeTags(toggleChip(state.tags, value, selected))
              }
              onToggleAll={() => actions.changeTags(tags.toggleAllResult)}
            />
            <Box>
              <FormControlLabel
                control={
                  <Switch
                    checked={state.filterTagsAsAnd}
                    onChange={(e) => actions.changeFilterTagsAsAnd(e.target.checked)}
                  />
                }
                label={t('only_books_with_all_tags')}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={state.filterOutTags}
                    onChange={(e) => actions.changeFilterOutTags(e.target.checked)}
                  />
                }
                label={t('filter_out_selected_tags')}
              />
            </Box>
          </>
        ) : null}

        <Button
          sx={{ alignSelf: 'flex-start', '&[aria-disabled=true]': { opacity: 0.5 } }}
          // Not `disabled`: that would drop the focus of whoever has just pressed it.
          aria-disabled={
            state.years === null &&
            state.tags === null &&
            state.bookType === null &&
            !state.onlyFavourite
          }
          onClick={() => {
            actions.changeOnlyFavourite(false);
            actions.changeYears(null);
            actions.changeTags(null);
            actions.changeBookType(null);
          }}
        >
          {t('bookshelf_clear_filters')}
        </Button>
      </Stack>
    </ResponsiveSheet>
  );
}
