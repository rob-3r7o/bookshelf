// The genres of the book in the form (plans/genres.md): the listed ones by their names in the app's
// language and the reader's own to choose from, or a new one that is typed. Built like the field for
// tags (tags-text-field.tsx). No Dart counterpart.
//
// Text that is no name for a genre stays as typed, with a message, and the form must not save: it
// asks `settle()` first, as with a rating.
import AddIcon from '@mui/icons-material/Add';
import CategoryIcon from '@mui/icons-material/Category';
import {
  Autocomplete,
  Box,
  Chip,
  FormHelperText,
  IconButton,
  InputAdornment,
  Paper,
  TextField,
} from '@mui/material';
import {
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
  type SyntheticEvent,
} from 'react';
import { tg } from '../../../core/i18n/genres';
import type { GenreSource } from '../../../logic/cubit/edit-book-cubit';
import { genreToAdd, matchesGenre, type GenreMistake } from '../../../logic/genre-lookup';
import {
  countGenres,
  GENRE_MAX_LENGTH,
  genreKey,
  listedGenre,
  MAX_GENRES,
  plainName,
  sortedGenres,
  type BookGenre,
} from '../../../model/book-genre';
import { GENRES } from '../../../model/discover/genres';
import { genreName, sortedByName } from '../../common/genre-name';
import { useLanguage } from '../../language-context';

export interface GenresFieldHandle {
  /** Adds what is typed: call it before saving. False: it cannot be, and the field says why. */
  settle(): boolean;
}

const mistakeText = (mistake: GenreMistake): string =>
  mistake === 'too-many'
    ? tg('bookshelf_genres_too_many', [MAX_GENRES])
    : mistake === 'too-long'
      ? tg('bookshelf_genres_too_long', [GENRE_MAX_LENGTH])
      : tg('bookshelf_genres_invalid');

/** Keyboard users go on from the next chip, or from the field: the one they used is gone. */
function focusNext(event: SyntheticEvent, field: HTMLElement | null) {
  const { nativeEvent } = event;
  if (nativeEvent instanceof MouseEvent && nativeEvent.detail !== 0) return;
  const chip = (event.target as Element).closest('[data-testid="genre-chip"]');
  const next = chip?.nextElementSibling ?? chip?.previousElementSibling;
  if (next instanceof HTMLElement) next.focus();
  else field?.focus();
}

export function GenresField({
  genres,
  libraryGenres,
  text,
  suggestedBy,
  onTextChange,
  onAdd,
  onRemove,
  readOnly = false,
  ref,
}: {
  genres: readonly BookGenre[];
  /** Those of the library's books, also several times. */
  libraryGenres: readonly BookGenre[];
  /** The text typed but not added yet. */
  text: string;
  /** Who chose the genres, if not the reader. */
  suggestedBy: GenreSource | null;
  onTextChange: (text: string) => void;
  onAdd: (genre: BookGenre) => void;
  onRemove: (genre: BookGenre) => void;
  readOnly?: boolean;
  ref?: Ref<GenresFieldHandle>;
}) {
  const language = useLanguage((s) => s.active);
  const field = useRef<HTMLInputElement>(null);
  const hintId = useId();
  /** What is wrong with the text, once the reader has tried to add it. */
  const [mistake, setMistake] = useState<GenreMistake | null>(null);
  const offered = useMemo(
    () => sortedByName(sortedGenres([...GENRES.map(listedGenre), ...libraryGenres]), language),
    [libraryGenres, language],
  );
  const chosen = useMemo(() => sortedByName(sortedGenres(genres), language), [genres, language]);

  const change = (next: string) => {
    setMistake(null);
    onTextChange(next);
  };
  /** False when the text cannot be added. */
  const add = (typed: string): boolean => {
    const result = genreToAdd(typed, genres, offered);
    if (result !== null && 'mistake' in result) {
      setMistake(result.mistake);
      return false;
    }
    if (result !== null) onAdd(result.genre);
    change('');
    return true;
  };
  const pick = (genre: BookGenre) => {
    if (countGenres(genres) >= MAX_GENRES) return setMistake('too-many');
    onAdd(genre);
    change('');
  };

  useImperativeHandle(ref, () => ({
    settle() {
      if (text === '') return true;
      const isDone = add(text);
      if (!isDone) field.current?.focus();
      return isDone;
    },
  }));

  const hint =
    genres.length === 0 || suggestedBy === null
      ? null
      : tg(
          suggestedBy === 'discover'
            ? 'bookshelf_genres_from_discover'
            : 'bookshelf_genres_suggested',
        );
  const message = mistake === null ? hint : mistakeText(mistake);

  return (
    <Paper
      elevation={0}
      sx={{ bgcolor: 'action.hover', borderRadius: 3, p: 0.5, pb: chosen.length > 0 ? 1 : 0.5 }}
    >
      <Autocomplete<BookGenre, false, true, true>
        freeSolo
        disableClearable
        readOnly={readOnly}
        options={offered}
        value=""
        openOnFocus
        inputValue={text}
        onInputChange={(_, next, reason) => {
          if (reason === 'input') change(next);
        }}
        onChange={(_, picked, reason) => {
          if (readOnly) return;
          if (reason === 'selectOption') pick(picked as BookGenre);
          else add(picked);
        }}
        getOptionKey={(option) => option}
        getOptionLabel={(option) =>
          // MUI also asks for the name of a text that was typed; ours all begin like this.
          /^[gc]:/.test(option) ? genreName(option as BookGenre) : option
        }
        filterOptions={(options, { inputValue }) => {
          const taken = new Set(genres.map(genreKey));
          const found = options.filter(
            (genre) =>
              !taken.has(genreKey(genre)) && matchesGenre(genre, genreName(genre), inputValue),
          );
          const typed = genreToAdd(inputValue, genres, options);
          if (typed !== null && 'genre' in typed && !options.includes(typed.genre))
            found.push(typed.genre);
          return found;
        }}
        renderOption={({ key, ...props }, option) => (
          <li key={key} {...props}>
            <Box component="span" sx={{ overflowWrap: 'anywhere', minWidth: 0 }}>
              {offered.includes(option) ? (
                <bdi>{genreName(option)}</bdi>
              ) : (
                tg('bookshelf_genres_typed', [plainName(option)])
              )}
            </Box>
          </li>
        )}
        renderInput={(params) => (
          <TextField
            {...params}
            label={tg('bookshelf_genres_enter')}
            variant="filled"
            fullWidth
            error={mistake !== null}
            inputRef={field}
            data-testid="genres-input"
            slotProps={{
              ...params.slotProps,
              input: {
                ...params.slotProps.input,
                disableUnderline: true,
                readOnly,
                sx: { borderRadius: 3 },
                startAdornment: (
                  <InputAdornment position="start">
                    <CategoryIcon color="primary" />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      edge="end"
                      aria-label={tg('bookshelf_genres_add')}
                      disabled={text.trim() === '' || readOnly}
                      onClick={() => add(text)}
                    >
                      <AddIcon />
                    </IconButton>
                  </InputAdornment>
                ),
              },
              htmlInput: {
                ...params.slotProps.htmlInput,
                // Enter adds what is typed; it does not send the form as well.
                onKeyDown: (event: KeyboardEvent) => {
                  if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey)
                    event.preventDefault();
                },
                'aria-describedby': message === null ? undefined : hintId,
              },
            }}
          />
        )}
      />
      {/* Always there, so that a screen reader says what comes into it. */}
      <Box role="status">
        {message !== null ? (
          <FormHelperText
            id={hintId}
            error={mistake !== null}
            data-testid="genres-message"
            sx={{ px: 1.5, overflowWrap: 'anywhere' }}
          >
            {message}
          </FormHelperText>
        ) : null}
      </Box>
      {chosen.length > 0 ? (
        <Box
          role="group"
          aria-label={tg('bookshelf_genres_chosen')}
          sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, px: 1, pt: 1 }}
        >
          {chosen.map((genre) => {
            const name = genreName(genre);
            const remove = (event: SyntheticEvent) => {
              focusNext(event, field.current);
              if (mistake === 'too-many') setMistake(null);
              onRemove(genre);
            };
            return (
              <Chip
                key={genre}
                // A real button leaves Ctrl+Enter to the form; as a `div`, MUI takes it for Enter.
                component="button"
                data-testid="genre-chip"
                color="primary"
                variant="outlined"
                label={<bdi>{name}</bdi>}
                onClick={readOnly ? undefined : remove}
                onDelete={readOnly ? undefined : remove}
                aria-label={tg('bookshelf_genres_remove_one', [name])}
                sx={{
                  maxWidth: '100%',
                  height: 'auto',
                  py: 0.5,
                  '& .MuiChip-label': { overflowWrap: 'anywhere', whiteSpace: 'normal' },
                }}
              />
            );
          })}
        </Box>
      ) : null}
    </Paper>
  );
}
