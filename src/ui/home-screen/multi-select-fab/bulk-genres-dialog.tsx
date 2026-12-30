// The genres of the selected books: some are added to all of them, or taken away; what else each
// book has stays. Loaded when it is first opened. No Dart counterpart.
import { Box, Button, FormControlLabel, FormHelperText, Radio, RadioGroup } from '@mui/material';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { t } from '../../../core/i18n/en';
import { tg } from '../../../core/i18n/genres';
import { genresOfBooks } from '../../../logic/genres';
import { genreKey, type BookGenre } from '../../../model/book-genre';
import { GenresField, type GenresFieldHandle } from '../../add-book-screen/widgets/genres-field';
import { useLibrary, useSelectedBooks } from '../../app-shell/app-stores';
import { ResponsiveSheet } from '../../app-shell/responsive-sheet';
import { genreName, sortedByName } from '../../common/genre-name';
import { useLanguage } from '../../language-context';
import { ChipStrip } from '../sort-bottom-sheet/chip-strip';
import { Notes, type DialogProps } from './bulk-edit-dialogs';

type How = 'add' | 'remove';

export function BulkGenresDialog({
  open,
  onClose,
  onClosed,
  hidden,
  note,
  busy,
  onSubmit,
}: DialogProps & { onSubmit: (genres: readonly BookGenre[], how: How) => void }) {
  const [how, setHow] = useState<How>('add');
  const [genres, setGenres] = useState<Record<How, readonly BookGenre[]>>({ add: [], remove: [] });
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const field = useRef<GenresFieldHandle>(null);
  const messageId = useId();
  const books = useLibrary((s) => s.books);
  const selected = useSelectedBooks((s) => s.ids);
  const language = useLanguage((s) => s.active);

  const inLibrary = useMemo(() => genresOfBooks(books), [books]);
  /** What can be taken away. */
  const inSelected = useMemo(
    () => sortedByName(genresOfBooks(books.filter(({ id }) => selected.has(id!))), language),
    [books, selected, language],
  );
  const has = (list: readonly BookGenre[], genre: BookGenre) =>
    list.some((each) => genreKey(each) === genreKey(genre));
  // What `settle` adds is read at once, before the next drawing.
  const latest = useRef(genres);
  const change = (next: readonly BookGenre[]) => {
    latest.current = { ...latest.current, [how]: next };
    setGenres(latest.current);
    setMissing(false);
  };
  const without = (genre: BookGenre) =>
    latest.current[how].filter((each) => genreKey(each) !== genreKey(genre));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || (how === 'add' && field.current?.settle() === false)) return;
    // Meanwhile another tab or device may have taken one away.
    const chosen =
      how === 'add'
        ? latest.current.add
        : inSelected.filter((genre) => has(latest.current.remove, genre));
    if (chosen.length === 0) setMissing(true);
    else onSubmit(chosen, how);
  };

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      onClosed={onClosed}
      title={tg('bookshelf_genres_bulk')}
      data-testid="bulk-genres-dialog"
      actions={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t('cancel')}
          </Button>
          <Button
            variant="contained"
            type="submit"
            form="bulk-genres-form"
            disabled={busy}
            aria-describedby={missing ? messageId : undefined}
          >
            {t('save')}
          </Button>
        </>
      }
    >
      <form id="bulk-genres-form" onSubmit={submit} noValidate>
        <Notes hidden={hidden} note={note} />
        <RadioGroup
          aria-label={tg('bookshelf_genres_bulk')}
          value={how}
          onChange={(e) => {
            setHow(e.target.value as How);
            setMissing(false);
          }}
          sx={{ mb: 1 }}
        >
          <FormControlLabel
            value="add"
            control={<Radio autoFocus />}
            label={tg('bookshelf_genres_bulk_add')}
          />
          <FormControlLabel
            value="remove"
            // Nothing to take away.
            disabled={inSelected.length === 0}
            control={<Radio />}
            label={tg('bookshelf_genres_bulk_remove')}
          />
        </RadioGroup>
        {how === 'add' ? (
          <GenresField
            ref={field}
            genres={genres.add}
            libraryGenres={inLibrary}
            text={text}
            suggestedBy={null}
            onTextChange={(next) => {
              setText(next);
              setMissing(false);
            }}
            onAdd={(genre) => change([...without(genre), genre])}
            onRemove={(genre) => change(without(genre))}
            readOnly={busy}
          />
        ) : (
          <ChipStrip
            label={tg('bookshelf_discover_genres')}
            testId="bulk-genre-chips"
            chips={inSelected.map((genre) => ({
              value: genre,
              label: genreName(genre),
              selected: has(genres.remove, genre),
            }))}
            onToggle={(value, chosen) => {
              const genre = value as BookGenre;
              if (!busy) change(chosen ? [...without(genre), genre] : without(genre));
            }}
          />
        )}
        <Box role="status">
          {missing ? (
            <FormHelperText id={messageId} error>
              {tg('bookshelf_genres_choose')}
            </FormHelperText>
          ) : null}
        </Box>
      </form>
    </ResponsiveSheet>
  );
}
