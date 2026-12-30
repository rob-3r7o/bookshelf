// Port of the body of lib/ui/add_book_screen/add_book_screen.dart (the form, validation messages,
// save). The draft (`edit-book-cubit.ts`) holds the book being edited; this view reads it and
// pushes every change back. Saving, conflicts and leaving:
//  - Validation (title, author, finish before start) reports through the snackbar like Dart and
//    moves focus to the field that needs attention.
//  - Save new -> replace the route with /book/:id (Back then returns to where the form was opened,
//    Dart's pushAndRemoveUntil to the home screen); save edit -> back (contract 6).
//  - A guarded save that finds the stored book changed opens the conflict dialog (contract 3):
//    Overwrite, Reload (discard the draft) or Keep editing. A failed write keeps the draft.
//  - The draft is read-only while a save runs; the buttons stay focusable (aria-disabled), so
//    focus is not lost.
//  - Unsaved edits ask before leaving (decision 7); Ctrl/Cmd+Enter saves from anywhere in the form.
//  - They also survive the app being closed (plans/phase-11.md decision 8, use-kept-form.ts), until
//    they are saved or discarded.
// Layout: one column on phones; from 900 px the cover is a sticky left column.
// Deviations (see also the widgets): the screen title for a duplicate is "Duplicate book"; a tag
// or a genre that was typed but not added is added when saving (Dart lost it); the Enter key never
// submits.
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  InputAdornment,
  Stack,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import BookIcon from '@mui/icons-material/Book';
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import CollectionsBookmarkIcon from '@mui/icons-material/CollectionsBookmark';
import DescriptionIcon from '@mui/icons-material/Description';
import FormatListNumberedIcon from '@mui/icons-material/FormatListNumbered';
import KeyboardIcon from '@mui/icons-material/Keyboard';
import LibraryBooksIcon from '@mui/icons-material/LibraryBooks';
import NoteAltIcon from '@mui/icons-material/NoteAlt';
import NumbersIcon from '@mui/icons-material/Numbers';
import PersonIcon from '@mui/icons-material/Person';
import PublicIcon from '@mui/icons-material/Public';
import RateReviewIcon from '@mui/icons-material/RateReview';
import SubtitlesIcon from '@mui/icons-material/Subtitles';
import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { useNavigate } from 'react-router';
import { useStore, type StoreApi } from 'zustand';
import { BookStatus } from '../../core/constants/enums/book-status';
import { t } from '../../core/i18n/en';
import type { EditBookState, SaveOptions, SaveResult } from '../../logic/cubit/edit-book-cubit';
import type { FormMode, UnfinishedForm } from '../../logic/unfinished/form-snapshot';
import { hasUnsaved } from '../../logic/unfinished/keep-form';
import { seriesNames } from '../../logic/series';
import type { BookGenre } from '../../model/book-genre';
import { useLibrary } from '../app-shell/app-stores';
import { focusAfter } from '../common/focus-after';
import type { RatingInputHandle } from '../common/rating-input';
import { useOpenEditor } from '../common/use-open-editor';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useShortcut } from '../app-shell/shortcuts-context';
import { useSnackbar } from '../app-shell/snackbar-context';
import { DiscardChangesDialog, UnsavedChangesDialog } from '../app-shell/unsaved-changes-dialog';
import { useGoBack } from '../app-shell/use-go-back';
import { useRepository } from '../app-shell/use-repository';
import { useUnfinishedBook } from '../app-shell/use-unfinished-book';
import { useUnsavedChangesGuard } from '../app-shell/use-unsaved-changes';
import { ConflictDialog, type ConflictKind } from './conflict-dialog';
import { PendingCoverDialog } from './pending-cover-dialog';
import type { ScannerDialog } from '../barcode-scanner-screen/scanner-dialog';
import { ab, FORM_TITLE } from './strings';
import { useKeptForm } from './use-kept-form';
import { BookRatingBar } from './widgets/book-rating-bar';
import { BookStatusRow } from './widgets/book-status-row';
import { BookTextField } from './widgets/book-text-field';
import { BookTypeDropdown } from './widgets/book-type-dropdown';
import { CoverViewEdit } from './widgets/cover-view-edit';
import { GenresField, type GenresFieldHandle } from './widgets/genres-field';
import { ReadingRow } from './widgets/reading-row';
import { TagsTextField } from './widgets/tags-text-field';

/** Dart `Constants.maxLongTextLength`. */
const MAX_LONG_TEXT = 50000;
/** A whole number or one with two decimals, `2.5`; a comma is a point. */
const seriesNumberOnly = (text: string) =>
  /^\d{0,4}(\.\d{0,2})?/.exec(text.replace(',', '.'))?.[0] ?? '';
const digitsOnly = (text: string) => text.replace(/\D/g, '');
/** Dart `FilteringTextInputFormatter.allow(RegExp(r'^-?\d{0,4}'))`: an optional minus and 4 digits. */
const yearOnly = (text: string) => /^-?\d{0,4}/.exec(text)?.[0] ?? '';

/** As wide as the form, also with a long word in large text: that one breaks. */
function Section({ children }: { children: ReactNode }) {
  const sx = { gridTemplateColumns: 'minmax(0, 1fr)', overflowWrap: 'anywhere' };
  return <Box sx={{ display: 'grid', gap: 1.5, minWidth: 0, ...sx }}>{children}</Box>;
}

function SaveButton({
  saving,
  onClick,
  variant,
  testId,
  sx,
  buttonRef,
}: {
  buttonRef?: Ref<HTMLButtonElement>;
  saving: boolean;
  onClick: () => void;
  variant: 'text' | 'contained';
  testId: string;
  sx?: object;
}) {
  return (
    <Button
      ref={buttonRef}
      variant={variant}
      onClick={() => !saving && onClick()}
      // Stays focusable while saving (focus is not lost); the click is ignored.
      aria-disabled={saving || undefined}
      aria-busy={saving || undefined}
      data-testid={testId}
      startIcon={
        saving ? (
          <CircularProgress size={16} color="inherit" aria-label={ab('bookshelf_saving')} />
        ) : undefined
      }
      sx={{ '&[aria-disabled=true]': { opacity: 0.7 }, ...sx }}
    >
      {t('save')}
    </Button>
  );
}

export function BookForm({
  store,
  mode,
  bookId,
  backFallback,
  sourceId = bookId,
  continued = null,
  onReload,
}: {
  store: StoreApi<EditBookState>;
  mode: FormMode;
  /** The stored book being edited (edit mode). */
  bookId: number | null;
  /** Where Back goes when the page was opened directly. */
  backFallback: string;
  /** The book in the address: also the one a duplicate is made of. */
  sourceId?: number | null;
  /** The form was open when the app was closed, and goes on. */
  continued?: UnfinishedForm | null;
  /** Edit mode: discard the draft and open the stored book again. */
  onReload?: () => Promise<void>;
}) {
  useOpenEditor();
  const repo = useRepository();
  const navigate = useNavigate();
  const goBack = useGoBack(backFallback);
  const notifier = useSnackbar();
  const authors = useLibrary((s) => s.authors);
  const publishers = useLibrary((s) => s.publishers);
  const allTags = useLibrary((s) => s.tags);
  const allBooks = useLibrary((s) => s.books);
  const allSeriesNames = useMemo(() => seriesNames(allBooks), [allBooks]);

  const libraryGenres = useMemo(
    () => [...new Set<BookGenre>(allBooks.flatMap((book) => book.genres))],
    [allBooks],
  );

  const draft = useStore(store, (s) => s.draft);
  const saving = useStore(store, (s) => s.saving);
  const unsaved = useStore(store, hasUnsaved);
  const texts = useStore(store, (s) => s.texts);
  const genresFrom = useStore(store, (s) => s.genresFrom);
  const actions = store.getState();
  const { formToken, flushDraft, endDraft, onceKept } = useKeptForm({
    store,
    mode,
    bookId: sourceId,
    continued,
  });

  const [Scanner, setScanner] = useState<typeof ScannerDialog | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const scanButton = useRef<HTMLButtonElement>(null);
  /** The camera and the decoder load when they are first needed; without them the form stays. */
  const openScanner = () => {
    setScannerOpen(true);
    if (Scanner) return;
    import('../barcode-scanner-screen/scanner-dialog').then(
      (loaded) => setScanner(() => loaded.ScannerDialog),
      (error: unknown) => {
        console.error('The scanner could not be loaded', error);
        if (unmounted.current) return;
        setScannerOpen(false);
        notifier.notify(t('bookshelf_screen_load_failed'), { replace: true });
      },
    );
  };
  const addReading = useRef<HTMLButtonElement>(null);
  // A chosen cover file is decoded and resized asynchronously: until it is in the draft, saving
  // waits for it, and leaving counts as discarding it.
  const [coverPreparing, setCoverPreparing] = useState(false);
  const pendingCover = useRef<Promise<void> | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [reloading, setReloadingState] = useState(false);
  // Read synchronously by run() (Save, Ctrl/Cmd+Enter) to refuse a save during a reload.
  const reloadingRef = useRef(false);
  const setReloading = (value: boolean) => {
    reloadingRef.current = value;
    setReloadingState(value);
  };
  // Saving (waiting for a cover included) or reloading after a conflict: the form is read-only,
  // so nothing typed meanwhile can be left out of the save or replaced by the reload.
  const locked = saving || waiting || reloading;
  const running = useRef(false);
  // The form unmounted: a save still waiting for its cover does not write, and a save that
  // completes does not navigate any more.
  const unmounted = useRef(false);
  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
    };
  }, []);
  const prepareCover = (done: Promise<void>) => {
    pendingCover.current = done;
    setCoverPreparing(true);
    void done.then(() => {
      if (pendingCover.current === done) {
        pendingCover.current = null;
        setCoverPreparing(false);
      }
    });
  };

  // Text typed in the fields for tags or genres and not added yet is an unsaved change too.
  // A running save or reload counts too: even a clean form (e.g. a duplicate saved unchanged)
  // must not be left while its write is under way.
  const guard = useUnsavedChangesGuard(unsaved || coverPreparing || locked);
  // Once Save (or a reload) has started there is no "Discard": the save cannot be taken back
  // once it writes, so leaving is simply refused until it ends (a successful save then leaves
  // by itself; a failed one keeps the form).
  const blockerState = guard.blocker.state;
  useEffect(() => {
    if (locked && blockerState === 'blocked') guard.blocker.reset?.();
  }, [locked, blockerState, guard.blocker]);

  /** Asks before another unfinished book takes the place of what was typed here. */
  const [replacing, setReplacing] = useState<(() => void) | null>(null);
  const replaceWith = async (open: () => void) => {
    setReplacing(null);
    await endDraft();
    guard.allowLeaving();
    open();
  };
  const [invalid, setInvalid] = useState<'title' | 'author' | null>(null);
  const [conflict, setConflict] = useState<ConflictKind | null>(null);
  const [overwriting, setOverwriting] = useState(false);
  // Save pressed while the cover still downloads: which save to repeat once the user chose.
  const [coverChoice, setCoverChoice] = useState<'save' | 'overwrite' | null>(null);
  const titleRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const authorRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const ratingRef = useRef<RatingInputHandle>(null);
  /** A rating typed wrong stops a save; its field then says why and takes the focus. */
  const ratingIsWrong = () => ratingRef.current?.settle() === undefined && !!ratingRef.current;

  const genresRef = useRef<GenresFieldHandle>(null);

  const unfinishedBook = useUnfinishedBook({
    inForm: true,
    onDiscarded: (event) => event && focusAfter(event, titleRef.current),
    onContinue: (open) => {
      if (locked) return;
      if (unsaved || coverPreparing) setReplacing(() => open);
      else void replaceWith(open);
    },
  });

  function finish(result: Extract<SaveResult, { kind: 'saved' }>) {
    void endDraft();
    if (unmounted.current) return;
    guard.allowLeaving();
    if (mode === 'edit') goBack();
    else void navigate(paths.book(result.id), { replace: true });
  }

  async function run(kind: 'save' | 'overwrite', opts: SaveOptions = {}) {
    if (store.getState().saving || running.current || reloadingRef.current) return;
    if (ratingIsWrong()) return;
    // Likewise a genre; one that was typed and not added (Enter) is added now.
    if (genresRef.current?.settle() === false) return;
    running.current = true;
    try {
      await runGuarded(kind, opts);
    } finally {
      running.current = false;
    }
  }

  /** "Wait for downloading to finish": the form stays locked until the cover job ends, then saves. */
  async function waitThenRun(kind: 'save' | 'overwrite') {
    if (running.current || reloadingRef.current) return;
    running.current = true;
    setWaiting(true);
    try {
      await store.getState().waitForCover();
    } finally {
      running.current = false;
      if (!unmounted.current) setWaiting(false);
    }
    if (!unmounted.current) await run(kind);
  }

  async function runGuarded(kind: 'save' | 'overwrite', opts: SaveOptions) {
    // A cover that is still being prepared would be missed by the save: wait for it.
    if (pendingCover.current) {
      setWaiting(true);
      try {
        await pendingCover.current;
      } finally {
        if (!unmounted.current) setWaiting(false);
      }
      if (unmounted.current) return;
    }
    // A tag that was typed but not added (Enter) would be lost: add it now.
    const { tag } = store.getState().texts;
    if (tag.trim() !== '') {
      store.getState().addTag(tag);
      store.getState().setTexts({ tag: '' });
    }
    const result =
      kind === 'save'
        ? await store.getState().save(repo, Date.now, { ...opts, formToken })
        : await store.getState().overwrite(repo, Date.now, { ...opts, formToken });
    if (kind === 'overwrite') setOverwriting(false);
    switch (result.kind) {
      case 'saved':
        setConflict(null);
        finish(result);
        return;
      case 'invalid':
        setConflict(null);
        notifier.notify(t(result.error), { replace: true });
        if (result.error === 'title_cannot_be_empty') {
          setInvalid('title');
          titleRef.current?.focus();
        } else if (result.error === 'author_cannot_be_empty') {
          setInvalid('author');
          authorRef.current?.focus();
        }
        return;
      case 'conflict':
        setConflict('changed');
        return;
      case 'missing':
        setConflict('missing');
        return;
      case 'failed':
        console.error('Saving the book failed', result.error);
        setConflict(null);
        notifier.notify(ab('bookshelf_save_failed'), { replace: true });
        saveRef.current?.focus();
        return;
      case 'cover-downloading':
        // Both choices are the user's; the conflict dialog (overwrite) gives way to this one.
        setConflict(null);
        setCoverChoice(kind);
        return;
      case 'busy':
        return;
    }
  }

  useShortcut('Mod+Enter', () => void run('save'), { scope: 'editable', description: 'save' });

  return (
    <>
      <ScreenAppBar
        title={t(FORM_TITLE[mode])}
        back="always"
        backFallback={backFallback}
        actions={
          <SaveButton
            saving={locked}
            onClick={() => void run('save')}
            variant="text"
            buttonRef={saveRef}
            testId="save-button"
            sx={{ fontSize: '1rem' }}
          />
        }
      />
      {unfinishedBook}
      {continued?.wasDeleted ? (
        <Alert severity="info" sx={{ maxWidth: 944, mx: 'auto', mt: 1.5 }}>
          {t('bookshelf_unfinished_deleted')}
        </Alert>
      ) : null}
      <Box
        component="form"
        noValidate
        aria-busy={locked || undefined}
        data-testid="book-form"
        onSubmit={(event) => event.preventDefault()}
        sx={{
          maxWidth: 1100,
          mx: 'auto',
          px: { xs: 1.5, md: 3 },
          pt: { xs: 1.5, md: 2 },
          pb: 6,
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(260px, 340px) minmax(0, 1fr)' },
          columnGap: 4,
          rowGap: 2,
          alignItems: 'start',
        }}
      >
        <Box sx={{ position: { md: 'sticky' }, top: { md: 80 }, minWidth: 0 }}>
          <CoverViewEdit
            store={store}
            bookId={bookId}
            onPrepare={prepareCover}
            locked={locked}
            onLeaving={flushDraft}
            onceKept={onceKept}
          />
        </Box>

        <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          <Section>
            <BookTextField
              label={t('enter_title')}
              icon={<BookIcon color="primary" />}
              value={draft.title}
              onChange={(v) => {
                setInvalid(null);
                actions.setTitle(v);
              }}
              maxLength={255}
              lines="wrap"
              autoCapitalize="sentences"
              autoFocus={mode !== 'edit' || continued !== null}
              readOnly={locked}
              error={invalid === 'title'}
              inputRef={titleRef}
              testId="field-title"
            />
            <BookTextField
              label={t('enter_subtitle')}
              icon={<SubtitlesIcon color="primary" />}
              value={draft.subtitle ?? ''}
              onChange={(v) => actions.setSubtitle(v)}
              maxLength={255}
              lines="wrap"
              autoCapitalize="sentences"
              readOnly={locked}
              testId="field-subtitle"
            />
            <BookTextField
              label={t('enter_author')}
              icon={<PersonIcon color="primary" />}
              value={draft.author}
              onChange={(v) => {
                setInvalid(null);
                actions.setAuthor(v);
              }}
              maxLength={255}
              lines="wrap"
              autoCapitalize="words"
              suggestions={authors}
              readOnly={locked}
              error={invalid === 'author'}
              inputRef={authorRef}
              testId="field-author"
            />
            <Box
              sx={{
                display: 'grid',
                gap: 1.5,
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              }}
            >
              <BookTextField
                label={t('bookshelf_series')}
                icon={<CollectionsBookmarkIcon color="primary" />}
                value={draft.series ?? ''}
                onChange={(v) => actions.setSeries(v)}
                maxLength={255}
                lines="wrap"
                autoCapitalize="words"
                suggestions={allSeriesNames}
                readOnly={locked}
                testId="field-series"
              />
              {draft.series !== null ? (
                <BookTextField
                  label={t('bookshelf_series_number')}
                  icon={<FormatListNumberedIcon color="primary" />}
                  value={texts.seriesNumber}
                  onChange={(v) => {
                    actions.setTexts({ seriesNumber: v });
                    actions.setSeriesNumber(v);
                  }}
                  maxLength={7}
                  filter={seriesNumberOnly}
                  // With a point: a book between two others is 2.5.
                  inputMode="decimal"
                  readOnly={locked}
                  ltr
                  testId="field-series-number"
                />
              ) : null}
            </Box>
          </Section>

          <Section>
            <BookStatusRow
              status={draft.status}
              onChange={(v) => actions.setStatus(v)}
              readOnly={locked}
            />
            {draft.status === BookStatus.read ? (
              <BookRatingBar
                ref={ratingRef}
                rating={draft.rating}
                onChange={(v) => (v === null ? actions.clearRating() : actions.setRating(v))}
                readOnly={locked}
              />
            ) : null}
          </Section>

          <Section>
            {draft.readings.map((reading, index) => (
              <ReadingRow
                // Readings have no identity of their own; an index is the only key there is.
                key={index}
                index={index}
                reading={reading}
                onStartDate={(date) => actions.setReadingStartDate(index, date)}
                onFinishDate={(date) => actions.setReadingFinishDate(index, date)}
                onCustomTime={(time) => actions.setCustomReadingTime(index, time)}
                onRemove={(event) => {
                  actions.removeReading(index);
                  focusAfter(event, addReading.current);
                }}
                readOnly={locked}
              />
            ))}
            <Button
              ref={addReading}
              variant="outlined"
              startIcon={<AddIcon />}
              onClick={() => !locked && actions.addReading()}
              aria-disabled={locked || undefined}
              sx={{ borderRadius: 3, minHeight: 48 }}
              data-testid="add-reading"
            >
              {t('add_additional_reading_time')}
            </Button>
          </Section>

          <Section>
            <BookTypeDropdown
              format={draft.bookFormat}
              onChange={(v) => actions.setBookFormat(v)}
              readOnly={locked}
            />
            <BookTextField
              label={t('enter_publisher')}
              icon={<LibraryBooksIcon color="primary" />}
              value={draft.publisher ?? ''}
              onChange={(v) => actions.setPublisher(v)}
              maxLength={255}
              lines="wrap"
              autoCapitalize="sentences"
              suggestions={publishers}
              readOnly={locked}
              testId="field-publisher"
            />
            <Box
              sx={{
                display: 'grid',
                gap: 1.5,
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              }}
            >
              <BookTextField
                label={t('enter_pages')}
                icon={<DescriptionIcon color="primary" />}
                value={texts.pages}
                onChange={(v) => {
                  actions.setTexts({ pages: v });
                  actions.setPages(v);
                }}
                maxLength={10}
                filter={digitsOnly}
                inputMode="numeric"
                readOnly={locked}
                ltr
                testId="field-pages"
              />
              <BookTextField
                label={t('enter_publication_year')}
                icon={<CalendarMonthIcon color="primary" />}
                value={texts.year}
                onChange={(v) => {
                  actions.setTexts({ year: v });
                  actions.setPublicationYear(v);
                }}
                maxLength={5}
                filter={yearOnly}
                // `numeric` has no minus sign on phones; negative years (BCE) are allowed.
                inputMode="text"
                readOnly={locked}
                ltr
                testId="field-year"
              />
            </Box>
            <BookTextField
              label={t('enter_description')}
              icon={<KeyboardIcon color="primary" />}
              value={draft.description ?? ''}
              onChange={(v) => actions.setDescription(v)}
              maxLength={MAX_LONG_TEXT}
              lines="long"
              counter
              autoCapitalize="sentences"
              readOnly={locked}
              testId="field-description"
            />
            <Box
              sx={{
                display: 'grid',
                gap: 1.5,
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              }}
            >
              <BookTextField
                label={t('isbn')}
                icon={<NumbersIcon color="primary" />}
                value={draft.isbn ?? ''}
                onChange={(v) => actions.setISBN(v)}
                maxLength={20}
                autoCapitalize="characters"
                readOnly={locked}
                ltr
                testId="field-isbn"
                endAdornment={
                  <InputAdornment position="end">
                    <IconButton
                      ref={scanButton}
                      aria-label={t('add_scan')}
                      data-testid="isbn-scan-button"
                      disabled={locked}
                      onClick={openScanner}
                    >
                      <CameraAltIcon />
                    </IconButton>
                  </InputAdornment>
                }
              />
              <BookTextField
                label={t('open_library_ID')}
                icon={<PublicIcon color="primary" />}
                value={draft.olid ?? ''}
                onChange={(v) => actions.setOLID(v)}
                maxLength={20}
                autoCapitalize="characters"
                readOnly={locked}
                ltr
                testId="field-olid"
              />
            </Box>
            <GenresField
              ref={genresRef}
              genres={draft.genres}
              libraryGenres={libraryGenres}
              text={texts.genre}
              suggestedBy={genresFrom}
              onTextChange={(genre) => actions.setTexts({ genre })}
              onAdd={(genre) => actions.addGenre(genre)}
              onRemove={(genre) => actions.removeGenre(genre)}
              readOnly={locked}
            />
            <TagsTextField
              tags={draft.tags}
              allTags={allTags}
              text={texts.tag}
              onTextChange={(tag) => actions.setTexts({ tag })}
              onAdd={(v) => actions.addTag(v)}
              onRemove={(v) => actions.removeTag(v)}
              readOnly={locked}
            />
          </Section>

          <Section>
            <BookTextField
              label={t('my_review')}
              icon={<RateReviewIcon color="primary" />}
              value={draft.myReview ?? ''}
              onChange={(v) => actions.setMyReview(v)}
              maxLength={MAX_LONG_TEXT}
              lines="long"
              counter
              autoCapitalize="sentences"
              readOnly={locked}
              testId="field-review"
            />
            <BookTextField
              label={t('notes')}
              icon={<NoteAltIcon color="primary" />}
              value={draft.notes ?? ''}
              onChange={(v) => actions.setNotes(v)}
              maxLength={MAX_LONG_TEXT}
              lines="long"
              counter
              autoCapitalize="sentences"
              readOnly={locked}
              testId="field-notes"
            />
          </Section>

          <Box sx={{ display: 'flex', gap: 1.5 }}>
            <Button
              variant="outlined"
              onClick={goBack}
              sx={{ flex: 10, minHeight: 48, borderRadius: 3 }}
              data-testid="cancel-button"
            >
              {t('cancel')}
            </Button>
            <SaveButton
              saving={locked}
              onClick={() => void run('save')}
              variant="contained"
              testId="save-button-bottom"
              sx={{ flex: 19, minHeight: 48, borderRadius: 3 }}
            />
          </Box>
        </Stack>
      </Box>

      {!locked && (
        <UnsavedChangesDialog blocker={guard.blocker} onDiscard={() => void endDraft()} />
      )}
      <DiscardChangesDialog
        open={replacing !== null && !locked}
        onKeep={() => setReplacing(null)}
        onDiscard={() => replacing && void replaceWith(replacing)}
      />
      <PendingCoverDialog
        open={coverChoice !== null}
        onClose={() => {
          // Back to the form; an overwrite goes back to the question it came from.
          if (coverChoice === 'overwrite') setConflict('changed');
          setCoverChoice(null);
        }}
        onWait={() => {
          const kind = coverChoice;
          setCoverChoice(null);
          if (kind !== null) void waitThenRun(kind);
        }}
        onSaveWithout={() => {
          const kind = coverChoice;
          setCoverChoice(null);
          if (kind !== null) void run(kind, { withoutPendingCover: true });
        }}
      />
      <ConflictDialog
        kind={conflict}
        busy={overwriting}
        onKeepEditing={() => setConflict(null)}
        onReload={() => {
          setConflict(null);
          // Discarding the edits on purpose: the form is replaced, so no leave prompt. Locked
          // until the reload ends, so nothing typed meanwhile is silently replaced.
          setReloading(true);
          (onReload?.() ?? Promise.resolve())
            .then(endDraft)
            .catch((error: unknown) => {
              console.error('Reloading the book failed', error);
              notifier.notify(t('bookshelf_load_failed'));
            })
            .finally(() => {
              if (!unmounted.current) setReloading(false);
            });
        }}
        onOverwrite={() => {
          // The conflict dialog lies over the field: it gives way.
          if (ratingIsWrong()) return setConflict(null);
          setOverwriting(true);
          void run('overwrite');
        }}
        onLeave={() => {
          // The book is gone: its page and the edit page both are dead ends.
          void endDraft();
          guard.allowLeaving();
          void navigate(paths.home, { replace: true });
        }}
      />
      {Scanner ? (
        <Scanner
          open={scannerOpen}
          onScanned={(isbn) => {
            if (!store.getState().saving && !locked) store.getState().setISBN(isbn);
            setScannerOpen(false);
          }}
          onClose={() => setScannerOpen(false)}
          returnFocusTo={() => scanButton.current}
        />
      ) : null}
    </>
  );
}
