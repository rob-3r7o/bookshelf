// "Group by genre" and the genres to filter by, in the sort and filter sheet, once some book has a
// genre. No Dart counterpart.
import { Box, FormControlLabel, FormHelperText, Switch, TextField } from '@mui/material';
import { useId, useMemo, useState } from 'react';
import { normalizeForSearch } from '../../../core/helpers/helpers';
import { tg } from '../../../core/i18n/genres';
import { genresOfBooks } from '../../../logic/genres';
import { NO_GENRE, type ListKind } from '../../../logic/sort/sort-state';
import { genreKey, sortedGenres, type BookGenre } from '../../../model/book-genre';
import { useAppStores, useLibrary, useSort } from '../../app-shell/app-stores';
import { genreName, sortedByName } from '../../common/genre-name';
import { useLanguage } from '../../language-context';
import { ChipStrip } from './chip-strip';

/** From so many genres on, their names can be searched. */
const MANY = 15;

export function GenreControls({ listKind }: { listKind: ListKind }) {
  const { sort } = useAppStores();
  const { genres: chosen, groupByGenre } = useSort(listKind, (s) => s.state);
  const books = useLibrary((s) => s.books);
  const language = useLanguage((s) => s.active);
  const actions = sort[listKind].getState();
  const hint = useId();
  const [query, setQuery] = useState('');

  const inLibrary = useMemo(() => genresOfBooks(books), [books]);
  const chips = useMemo(() => {
    const isGiven = (genre: string): genre is BookGenre => genre !== NO_GENRE;
    const keys = new Set(chosen.map((genre) => genre && genreKey(genre)));
    // Also a chosen one that no book has any more, so that it can be taken back.
    const all = sortedGenres([...inLibrary, ...chosen.filter(isGiven)]);
    const named = sortedByName(all, language).map((genre) => ({
      value: genre,
      label: genreName(genre),
      selected: keys.has(genreKey(genre)),
    }));
    return [
      ...named.filter((chip) => chip.selected),
      ...named.filter((chip) => !chip.selected),
      { value: NO_GENRE, label: tg('bookshelf_genres_none'), selected: keys.has(NO_GENRE) },
    ];
  }, [inLibrary, chosen, language]);

  // What is chosen stays, so that it can be taken back.
  const wanted = normalizeForSearch(chips.length > MANY ? query : '');
  const shown = chips.filter(
    ({ label, selected }) => selected || normalizeForSearch(label).includes(wanted),
  );

  return (
    <>
      <Box>
        <FormControlLabel
          control={
            <Switch
              checked={groupByGenre}
              onChange={(e) => actions.changeGroupByGenre(e.target.checked)}
              slotProps={{ input: { 'aria-describedby': hint } }}
            />
          }
          label={tg('bookshelf_genres_group')}
        />
        <FormHelperText id={hint} sx={{ mt: 0 }}>
          {tg('bookshelf_genres_group_hint')}
        </FormHelperText>
      </Box>
      <ChipStrip
        label={tg('bookshelf_discover_genres')}
        chips={shown}
        search={
          chips.length > MANY ? (
            <TextField
              size="small"
              fullWidth
              type="search"
              label={tg('bookshelf_genres_search')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              sx={{ mb: 1 }}
            />
          ) : null
        }
        testId="genre-chips"
        onToggle={(value, selected) => {
          const key = value && genreKey(value as BookGenre);
          const others = chosen.filter((genre) => (genre && genreKey(genre)) !== key);
          actions.changeGenres(selected ? [...others, value as (typeof chosen)[number]] : others);
        }}
      />
    </>
  );
}
