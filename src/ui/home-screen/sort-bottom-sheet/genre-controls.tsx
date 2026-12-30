// "Group by genre" and the genres to filter by, in the sort and filter sheet. Loaded with it when
// some book has a genre, as the first script has no room for their names. No Dart counterpart.
import { Box, FormControlLabel, FormHelperText, Switch } from '@mui/material';
import { useId, useMemo } from 'react';
import { tg } from '../../../core/i18n/genres';
import { genresOfBooks } from '../../../logic/genres';
import { NO_GENRE, type ListKind } from '../../../logic/sort/sort-state';
import { genreKey, sortedGenres, type BookGenre } from '../../../model/book-genre';
import { useAppStores, useLibrary, useSort } from '../../app-shell/app-stores';
import { genreName, sortedByName } from '../../common/genre-name';
import { useLanguage } from '../../language-context';
import { ChipStrip } from './chip-strip';

export default function GenreControls({ listKind }: { listKind: ListKind }) {
  const { sort } = useAppStores();
  const { genres: chosen, groupByGenre } = useSort(listKind, (s) => s.state);
  const books = useLibrary((s) => s.books);
  const language = useLanguage((s) => s.active);
  const actions = sort[listKind].getState();
  const hint = useId();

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
        chips={chips}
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
