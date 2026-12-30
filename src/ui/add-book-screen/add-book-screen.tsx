// Port of lib/ui/add_book_screen/add_book_screen.dart (its three modes, as routes; the barrel file
// lib/ui/add_book_screen/widgets/widgets.dart has no code):
//   /book/new            new book (status of the list the user came from, default format and tags)
//   /book/:id/edit       edit the stored book
//   /book/:id/duplicate  a copy of a stored book, with its cover (decision 5, book-actions.ts)
// Each route owns a draft (edit-book-cubit.ts) created when it opens: edits live in the draft
// until saved, and the draft remembers the revision it started from so a stale save is caught
// (contract 3). /book/new also opens prefilled from Open Library (P3-7): the mapped fields are in
// the URL, the cover and the description download after the form opens (contract 4). The genres come
// with the description, or are in the address (plans/genres.md).
// A form that was open when the app was closed goes on at the same addresses (plans/phase-11.md
// decision 8): the entry in the history then names it, and nothing is read again for it.
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { t } from '../../core/i18n/en';
import { duplicateDraftSource } from '../../logic/actions/book-actions';
import { createEditBookDraft, type PendingDownloads } from '../../logic/cubit/edit-book-cubit';
import { readSuggestionParams } from '../../logic/discover/suggestion-prefill';
import { createOpenLibraryDownloader } from '../../logic/open-library/downloader';
import { fromPrefillParams } from '../../logic/open-library/prefill-params';
import { listedGenre } from '../../model/book-genre';
import type { ChartCountry } from '../../model/discover/countries';
import type { FormMode, UnfinishedForm } from '../../logic/unfinished/form-snapshot';
import { useAppStores } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useSnackbar } from '../app-shell/snackbar-context';
import { useUnfinishedBook, type ContinuedArrival } from '../app-shell/use-unfinished-book';
import { useRepository } from '../app-shell/use-repository';
import { newBookDefaults } from '../search-ol-screen/new-book-defaults';
import { parseBookId } from '../book-screen/parse-book-id';
import { BookForm } from './book-form';
import { ab, FORM_TITLE } from './strings';
import { useBookSnapshot, type BookSnapshot } from './use-book-snapshot';

/**
 * The description of a suggestion of Discover, as its page showed it (Open Library's or Apple's, as
 * plain text); its code is loaded when a form needs it.
 */
const suggestedDescription =
  (suggestion: {
    work: string | null;
    apple: string | null;
    country: string | null;
    store: ChartCountry | null;
  }) =>
  (signal: AbortSignal) =>
    import('../../logic/discover/describe-suggestion').then(
      (m) => m.formDescription(suggestion, { signal }),
      () => ({ kind: 'error' as const, reason: 'network' as const, offline: true }),
    );

/**
 * `/book/new`, plain, prefilled from Open Library (`?title=&author=&coverId=&work=…`, decision 6)
 * or with a suggestion of Discover (suggestion-prefill.ts).
 * Keyed by the query: another prefill replaces the form (and its draft) instead of being ignored.
 */
export function NewBookScreen() {
  const { search } = useLocation();
  return (
    <FormPage>
      <NewBookSession key={search} search={search} />
    </FormPage>
  );
}

/** The form that is continued, if this visit is for one; else `children`. */
function FormPage({ children }: { children: React.ReactNode }) {
  const id = (useLocation().state as Partial<ContinuedArrival> | null)?.continued;
  return (
    <ContinuedOr key={id ?? ''} id={id}>
      {children}
    </ContinuedOr>
  );
}

function ContinuedOr({ id, children }: { id: string | undefined; children: React.ReactNode }) {
  const { unfinished } = useAppStores();
  // Kept, as the store forgets it when the form ends, which is before the page is left.
  const [form] = useState(() => {
    const { continued } = unfinished.getState();
    return continued !== null && continued.id === id ? continued.form : null;
  });
  return form ? <ContinuedSession form={form} /> : children;
}

function ContinuedSession({ form }: { form: UnfinishedForm }) {
  const repo = useRepository();
  const navigate = useNavigate();
  const [store] = useState(() => createEditBookDraft({ kind: 'unfinished', form }));
  const { mode, bookId } = form;
  useEffect(() => store.getState().start(), [store]);
  return (
    <BookForm
      store={store}
      mode={mode}
      bookId={mode === 'edit' ? bookId : null}
      sourceId={bookId}
      continued={form}
      backFallback={bookId === null ? paths.home : paths.book(bookId)}
      onReload={async () => {
        await repo.getBookSnapshot(bookId!); // when this fails, the form stays
        await navigate(paths.bookEdit(bookId!), { replace: true });
      }}
    />
  );
}

function NewBookSession({ search }: { search: string }) {
  const stores = useAppStores();
  const notifier = useSnackbar();
  const [store] = useState(() => {
    // The list the user is looking at (`home_screen.dart:_getStatusForNewBook`), the default format
    // and, for a new book (not a duplicate), the default tags (`_setDefaultTags`) are the
    // defaults the URL's values replace.
    const parsed = fromPrefillParams(search, newBookDefaults(stores, null));
    const suggestion = readSuggestionParams(search);
    let book = parsed.book;
    let pending: PendingDownloads | undefined =
      parsed.coverId !== null || parsed.work !== null
        ? { coverId: parsed.coverId, work: parsed.work }
        : undefined;
    if (suggestion) {
      const { series, seriesNumber, cover, apple, store: shop } = suggestion;
      book = book.copyWith({ series, seriesNumber });
      const describe =
        apple !== null || parsed.work !== null
          ? suggestedDescription({
              work: parsed.work,
              apple,
              country: stores.discoverPrefs.getState().country,
              store: shop,
            })
          : undefined;
      pending = { ...pending, appleCover: cover, describe };
    }
    if (parsed.genres.length > 0) {
      const genresFrom = suggestion ? 'discover' : 'openlibrary';
      pending = { ...pending, genres: parsed.genres.map(listedGenre), genresFrom };
    }
    return createEditBookDraft(
      { kind: 'new', book, pending },
      { downloader: createOpenLibraryDownloader() },
    );
  });
  // The prefill's downloads run once the form is open; the cleanup aborts them (restartable, so
  // StrictMode's replay is fine). A failed initial cover download is told once, without blocking.
  useEffect(() => {
    const stop = store.getState().start();
    let initial = store.getState().coverJob === 'downloading';
    const unsubscribe = store.subscribe((state, previous) => {
      if (!initial || state.coverJob === previous.coverJob) return;
      if (state.coverJob === 'failed') notifier.notify(t('bookshelf_form_cover_failed'));
      if (state.coverJob !== 'downloading') initial = false;
    });
    return () => {
      unsubscribe();
      stop();
    };
  }, [store, notifier]);
  return <BookForm store={store} mode="new" bookId={null} backFallback={paths.home} />;
}

/** Shell shown while a book loads or when it cannot be opened. */
function FormShell({
  mode,
  notice,
  children,
}: {
  mode: FormMode;
  notice?: React.ReactNode;
  children: React.ReactNode;
}) {
  const title = FORM_TITLE[mode];
  return (
    <>
      <ScreenAppBar title={t(title)} back="always" />
      {notice}
      <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}>{children}</Box>
    </>
  );
}

function NotFound({ mode }: { mode: FormMode }) {
  return (
    <FormShell mode={mode} notice={useUnfinishedBook({ inForm: true })}>
      <Box data-testid="book-not-found" sx={{ textAlign: 'center' }}>
        <Typography sx={{ mb: 2 }}>{t('bookshelf_not_found')}</Typography>
        <Button component={Link} to={paths.home} variant="contained">
          {t('bookshelf_go_home')}
        </Button>
      </Box>
    </FormShell>
  );
}

function LoadFailed({ mode }: { mode: FormMode }) {
  return (
    <FormShell mode={mode} notice={useUnfinishedBook({ inForm: true })}>
      <Box data-testid="book-load-error" sx={{ textAlign: 'center' }}>
        <Typography sx={{ mb: 2 }}>{t('bookshelf_load_failed')}</Typography>
        <Button component={Link} to={paths.home} variant="contained">
          {t('bookshelf_go_home')}
        </Button>
      </Box>
    </FormShell>
  );
}

function Loading({ mode }: { mode: FormMode }) {
  return (
    <FormShell mode={mode}>
      <CircularProgress aria-label={ab('bookshelf_loading_form')} data-testid="book-loading" />
    </FormShell>
  );
}

/** `/book/:id/edit`. */
export function EditBookScreen() {
  const { id: param } = useParams();
  const id = parseBookId(param);
  if (id === null) return <NotFound mode="edit" />;
  return (
    <FormPage>
      <EditLoader key={id} id={id} />
    </FormPage>
  );
}

function EditLoader({ id }: { id: number }) {
  const repo = useRepository();
  const loaded = useBookSnapshot(id);
  // A new generation replaces the form (and its draft) after "Reload".
  const [generation, setGeneration] = useState(0);
  if (loaded.status === 'loading') return <Loading mode="edit" />;
  if (loaded.status === 'error') return <LoadFailed mode="edit" />;
  if (loaded.status === 'not-found') return <NotFound mode="edit" />;
  return (
    <EditSession
      key={generation}
      snapshot={loaded.snapshot}
      onReload={async () => {
        loaded.replace(await repo.getBookSnapshot(id));
        setGeneration((g) => g + 1);
      }}
    />
  );
}

function EditSession({
  snapshot,
  onReload,
}: {
  snapshot: BookSnapshot;
  onReload: () => Promise<void>;
}) {
  const [store] = useState(() => createEditBookDraft({ kind: 'edit', snapshot }));
  const id = snapshot.book.id!;
  return (
    <BookForm
      store={store}
      mode="edit"
      bookId={id}
      backFallback={paths.book(id)}
      onReload={onReload}
    />
  );
}

/** `/book/:id/duplicate`. */
export function DuplicateBookScreen() {
  const { id: param } = useParams();
  const id = parseBookId(param);
  if (id === null) return <NotFound mode="duplicate" />;
  return (
    <FormPage>
      <DuplicateLoader key={id} id={id} />
    </FormPage>
  );
}

function DuplicateLoader({ id }: { id: number }) {
  const repo = useRepository();
  const loaded = useBookSnapshot(id);
  // undefined = not read yet, null = the book has no (readable) cover.
  const [cover, setCover] = useState<{ id: number; bytes: Uint8Array | null } | 'error' | null>(
    null,
  );
  const snapshot = loaded.status === 'ready' ? loaded.snapshot : null;
  const needsCover = snapshot?.book.hasCover === true;
  useEffect(() => {
    if (!needsCover) return undefined;
    let live = true;
    repo.readCover(id).then(
      (bytes) => live && setCover({ id, bytes }),
      (error: unknown) => {
        console.error('The cover to copy could not be read', error);
        if (live) setCover('error');
      },
    );
    return () => {
      live = false;
    };
  }, [repo, id, needsCover]);

  if (loaded.status === 'loading') return <Loading mode="duplicate" />;
  if (loaded.status === 'error' || cover === 'error') return <LoadFailed mode="duplicate" />;
  if (loaded.status === 'not-found') return <NotFound mode="duplicate" />;
  if (needsCover && (cover === null || cover.id !== id)) return <Loading mode="duplicate" />;
  const bytes = needsCover && cover !== null ? cover.bytes : null;
  return <DuplicateSession snapshot={loaded.snapshot} cover={bytes} />;
}

function DuplicateSession({
  snapshot,
  cover,
}: {
  snapshot: BookSnapshot;
  cover: Uint8Array | null;
}) {
  const [store] = useState(() => {
    const copy = duplicateDraftSource(snapshot.book, Date.now);
    // The cover bytes are copied with `set`; its blurhash goes with it (decision 5), but a
    // missing cover file leaves no hash behind.
    const book = copy.copyWith({
      hasCover: cover !== null,
      blurHash: cover !== null ? copy.blurHash : null,
    });
    return createEditBookDraft({ kind: 'new', book, cover });
  });
  return (
    <BookForm
      store={store}
      mode="duplicate"
      bookId={null}
      sourceId={snapshot.book.id}
      backFallback={paths.book(snapshot.book.id!)}
    />
  );
}
