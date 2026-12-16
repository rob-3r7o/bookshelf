// Port of lib/ui/add_book_screen/add_book_screen.dart (its three modes, as routes; the barrel file
// lib/ui/add_book_screen/widgets/widgets.dart has no code):
//   /book/new            new book (status of the list the user came from, default format and tags)
//   /book/:id/edit       edit the stored book
//   /book/:id/duplicate  a copy of a stored book, with its cover (decision 5, book-actions.ts)
// Each route owns a draft (edit-book-cubit.ts) created when it opens: edits live in the draft
// until saved, and the draft remembers the revision it started from so a stale save is caught
// (contract 3). Open Library and scanner entry points are Phase 3.
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { t, type StringKey } from '../../core/i18n/en';
import { duplicateDraftSource, newBookDraftSource } from '../../logic/actions/book-actions';
import { createEditBookDraft } from '../../logic/cubit/edit-book-cubit';
import { BookStatus } from '../../core/constants/enums/book-status';
import { useAppStores } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useRepository } from '../app-shell/use-repository';
import { parseBookId } from '../book-screen/parse-book-id';
import { BookForm, type FormMode } from './book-form';
import { ab } from './strings';
import { useBookSnapshot, type BookSnapshot } from './use-book-snapshot';

const TAG_SEPARATOR = '|||||';

/** `/book/new`. */
export function NewBookScreen() {
  const stores = useAppStores();
  const [store] = useState(() => {
    // `home_screen.dart:_getStatusForNewBook`: the list the user is looking at.
    const { order } = stores.listsOrder.getState();
    const { index } = stores.tabIndex.getState();
    const status = order[index] ?? BookStatus.read;
    const { bookFormat } = stores.defaultFormat.getState();
    // `add_book_screen.dart:_setDefaultTags`: default tags for a new book (not for a duplicate).
    const tags = stores.defaultTags.getState().tags;
    const book = newBookDraftSource(status, bookFormat, Date.now).copyWith({
      tags: tags.length > 0 ? tags.join(TAG_SEPARATOR) : null,
    });
    return createEditBookDraft({ kind: 'new', book });
  });
  return <BookForm store={store} mode="new" bookId={null} backFallback={paths.home} />;
}

/** Shell shown while a book loads or when it cannot be opened. */
function FormShell({ mode, children }: { mode: FormMode; children: React.ReactNode }) {
  const title: StringKey = mode === 'edit' ? 'edit_book' : 'duplicate_book';
  return (
    <>
      <ScreenAppBar title={t(title)} back="always" />
      <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}>{children}</Box>
    </>
  );
}

function NotFound({ mode }: { mode: FormMode }) {
  return (
    <FormShell mode={mode}>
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
    <FormShell mode={mode}>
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
  return <EditLoader key={id} id={id} />;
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
  return <DuplicateLoader key={id} id={id} />;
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
      backFallback={paths.book(snapshot.book.id!)}
    />
  );
}
