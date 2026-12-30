// Port of lib/ui/book_screen/book_screen.dart (+ widgets/*, see the files next to this one).
// The book is loaded by the id in the URL (reload and deep links work) into a route-scoped
// current-book store (contract 3). Every write goes through book-actions: they re-read the stored
// row and save it guarded, so this screen never writes its own copy.
// Layout: phones stack cover (on its blurhash background) and details; from 900 px the cover is a
// sticky column on the left and the details scroll on the right.
// Deviations (plans/phase-2.md decision 5): "Read N times" counts finished readings; Skip in the
// quick-rating dialog keeps the rating; the "Modified on" minutes are zero-padded. Also: dismissing
// the quick-rating dialog (Esc) cancels instead of finishing the book.
import { Backdrop, Box, Button, CircularProgress, Paper, Typography } from '@mui/material';
import {
  lazy,
  Suspense,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from 'react';
import { Link, useParams } from 'react-router';
import { useStore } from 'zustand';
import { t } from '../../core/i18n/en';
import {
  finishReading,
  noteProgress,
  restoreBook,
  deleteBookPermanentlyIfStillDeleted,
  softDeleteBook,
  startReading,
  toggleFavourite,
} from '../../logic/actions/book-actions';
import { createCurrentBookStore } from '../../logic/cubit/current-book-cubit';
import { BookFormat } from '../../core/constants/enums/book-format';
import { BookStatus } from '../../core/constants/enums/book-status';
import type { Book } from '../../model/book';
import { Repository } from '../../resources/repository';
import { AppStoresContext, useAppLibrary, useRatingType } from '../app-shell/app-stores';
import { jobsRunning, reloadOnce } from '../app-shell/reload-once';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useSnackbar } from '../app-shell/snackbar-context';
import { useGoBack } from '../app-shell/use-go-back';
import { BookDetail } from './book-detail';
import { BookDetailDateAddedUpdated } from './book-detail-date-added-updated';
import { BookDetailLong } from './book-detail-long';
import { BookScreenAppBar } from './book-screen-app-bar';
import { BookStatusDetail } from './book-status-detail';
import { BookTitleDetail } from './book-title-detail';
import { CoverView } from './cover-view';
import type { QuickRatingDialog } from './quick-rating-dialog';
import { QuotesCard } from './quotes-card';
import { ReadingProgress } from './reading-progress';
import { parseBookId } from './parse-book-id';
import { bs } from './strings';
import type { VersionsCard as LoadedVersionsCard } from './versions-card';

// A part of its own: the first script has no room for the rating control.
const loadRatingDialog = () => import('./quick-rating-dialog');

// Few books have one, and only after a merge. Without its code the rest of the page is there all the
// same.
const VersionsCard = lazy<ComponentType<ComponentProps<typeof LoadedVersionsCard>>>(() =>
  import('./versions-card').then(
    ({ VersionsCard: Shown }) => ({ default: Shown }),
    (error: unknown) => {
      console.error('The other versions could not be loaded', error);
      return { default: () => null };
    },
  ),
);

const FORMAT_LABEL = {
  [BookFormat.paperback]: 'book_format_paperback',
  [BookFormat.hardcover]: 'book_format_hardcover',
  [BookFormat.ebook]: 'book_format_ebook',
  [BookFormat.audiobook]: 'book_format_audiobook',
} as const;

function Card({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <Paper elevation={0} data-testid={testId} sx={{ p: 2, mb: 1.25, borderRadius: 3 }}>
      {children}
    </Paper>
  );
}

export function BookScreen() {
  const { id: param } = useParams();
  const id = parseBookId(param);
  if (id === null) return <BookNotFound />;
  return <LoadedBookScreen key={id} id={id} />;
}

function BookNotFound() {
  return (
    <>
      <ScreenAppBar title={t('bookshelf_app_name')} back="always" />
      <Box sx={{ p: 3 }} data-testid="book-not-found">
        <Typography sx={{ mb: 2 }}>{t('bookshelf_not_found')}</Typography>
        <Button component={Link} to={paths.home} variant="contained">
          {t('bookshelf_go_home')}
        </Button>
      </Box>
    </>
  );
}

function LoadedBookScreen({ id }: { id: number }) {
  const lib = useAppLibrary();
  const store = useMemo(() => createCurrentBookStore(lib, id), [lib, id]);
  // StrictMode runs effects twice: start/stop is repeatable and `load` is latest-wins.
  useEffect(() => {
    const stop = store.getState().start();
    void store.getState().load();
    return stop;
  }, [store]);
  const state = useStore(store);
  // While the book is being deleted the screen keeps showing it, so the vanished row (permanent
  // delete) never flashes the not-found page before we navigate away.
  const [leaving, setLeaving] = useState<Book | null>(null);
  const book = leaving ?? state.snapshot?.book ?? null;

  if (book !== null) return <BookView book={book} onLeaving={setLeaving} />;
  if (state.status === 'not-found') return <BookNotFound />;
  return (
    <>
      <ScreenAppBar title={t('bookshelf_app_name')} back="always" />
      <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}>
        {state.status === 'error' ? (
          <Box data-testid="book-load-error" sx={{ textAlign: 'center' }}>
            <Typography sx={{ mb: 2 }}>{bs('loadFailed')}</Typography>
            <Button component={Link} to={paths.home} variant="contained">
              {t('bookshelf_go_home')}
            </Button>
          </Box>
        ) : (
          <CircularProgress aria-label={bs('loading')} data-testid="book-loading" />
        )}
      </Box>
    </>
  );
}

function BookView({ book, onLeaving }: { book: Book; onLeaving: (book: Book | null) => void }) {
  const id = book.id!;
  const lib = useAppLibrary();
  const repo = useMemo(() => new Repository(lib), [lib]);
  const notifier = useSnackbar();
  const goBack = useGoBack();
  const ratingType = useRatingType((s) => s.ratingType);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(false);
  const [RatingDialog, setRatingDialog] = useState<typeof QuickRatingDialog | null>(null);
  const stores = useContext(AppStoresContext);
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  /** True once the dialog's code is here: a reload that was on its way is not wanted any more. */
  const dialogReady = useRef(false);
  const dialogLoaded = (loaded: { QuickRatingDialog: typeof QuickRatingDialog }) => {
    dialogReady.current = true;
    setRatingDialog(() => loaded.QuickRatingDialog);
  };
  // Fetched as soon as a book in progress is shown, so that "Finish" opens it at once. A failure
  // is told when the dialog is asked for.
  const inProgress = book.status === BookStatus.inProgress;
  useEffect(() => {
    if (!inProgress) return;
    loadRatingDialog().then(dialogLoaded, () => undefined);
  }, [inProgress]);
  // The rating dialog belongs to a book in progress: if an event moves the book on, close it
  // (the write is guarded too, so a late Save cannot overwrite the newer status).
  if (rating && book.status !== BookStatus.inProgress) setRating(false);

  // Start / Finish remove their own button; the status box takes the focus instead, and screen
  // readers hear the new status (it is a live region).
  const statusRef = useRef<HTMLDivElement>(null);
  const refocusStatus = useRef(false);
  useEffect(() => {
    if (!refocusStatus.current) return;
    refocusStatus.current = false;
    statusRef.current?.focus();
  }, [book.status]);

  /** False when the action failed; the reader has been told. */
  async function run(action: () => Promise<unknown>, onFailure?: () => void): Promise<boolean> {
    setBusy(true);
    try {
      // The actions say so when the book is no longer one that they are about.
      if ((await action()) === false) throw new Error('The book has changed');
      return true;
    } catch (error) {
      console.error('Book action failed', error);
      refocusStatus.current = false;
      onFailure?.();
      notifier.notify(bs('actionFailed'));
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** Asks for the rating of a book that is being finished; without its code the page stays. */
  const askRating = () => {
    setRating(true);
    if (RatingDialog) return;
    loadRatingDialog().then(dialogLoaded, (error: unknown) => {
      console.error('The rating dialog could not be loaded', error);
      if (!shown.current) return;
      setRating(false);
      notifier.notify(t('bookshelf_screen_load_failed'), { replace: true });
      // Gone after an update of the app: the page is then loaded again, as for a screen.
      void reloadOnce(() => shown.current && !dialogReady.current && !jobsRunning(stores));
    });
  };

  const changeStatus = () => {
    if (book.status === BookStatus.inProgress) {
      askRating();
      return;
    }
    refocusStatus.current = true;
    void run(() => startReading(repo, id, Date.now));
  };

  const finish = (stars: number | null) => {
    setRating(false);
    refocusStatus.current = true;
    return run(() => finishReading(repo, id, stars, Date.now));
  };

  const confirmed = (action: 'delete' | 'restore' | 'delete-permanently') => {
    if (action === 'restore') {
      void run(() => restoreBook(repo, id));
      return;
    }
    onLeaving(book);
    void run(
      async () => {
        if (action === 'delete') {
          await softDeleteBook(repo, id);
          goBack();
          return;
        }
        // Revalidated under the library lock: a book restored meanwhile is not deleted.
        const result = await deleteBookPermanentlyIfStillDeleted(repo, id);
        if (result === 'deleted') goBack();
        else onLeaving(null);
      },
      () => onLeaving(null),
    );
  };

  const hasLongTexts = [book.description, book.myReview, book.notes].some((x) => x);
  return (
    <>
      <BookScreenAppBar id={id} deleted={book.deleted} onConfirm={confirmed} />
      <Box
        data-testid="book-screen"
        sx={{
          maxWidth: 1100,
          mx: 'auto',
          pb: 6,
          display: { xs: 'block', md: 'grid' },
          gridTemplateColumns: {
            md: book.hasCover ? 'minmax(300px, 380px) minmax(0, 1fr)' : 'minmax(0, 720px)',
          },
          justifyContent: { md: 'center' },
          columnGap: { md: 4 },
          px: { md: 3 },
          pt: { md: 2 },
        }}
      >
        {book.hasCover ? (
          <Box sx={{ alignSelf: 'start', position: { md: 'sticky' }, top: { md: 80 } }}>
            <CoverView book={book} />
          </Box>
        ) : null}
        <Box sx={{ minWidth: 0, px: { xs: 1.25, md: 0 }, pt: { xs: 2, md: 0 } }}>
          <Box sx={{ mb: 2 }}>
            <BookTitleDetail book={book} />
          </Box>
          <Card testId="status-card">
            <BookStatusDetail
              book={book}
              ratingType={ratingType}
              busy={busy}
              statusRef={statusRef}
              onChangeStatus={changeStatus}
              onToggleFavourite={() => void run(() => toggleFavourite(repo, id))}
            />
            <ReadingProgress
              book={book}
              busy={busy}
              onSave={async (now, seen) => {
                let answer: boolean | Book = false;
                await run(async () => (answer = await noteProgress(repo, id, now, Date.now, seen)));
                return answer;
              }}
              // At the end of the book the next question is the one of the Finish button.
              onEnd={askRating}
            />
          </Card>
          <Card testId="details-card">
            <BookDetail title={t('book_format')} text={t(FORMAT_LABEL[book.bookFormat])} />
            {book.publisher !== null ? (
              <BookDetail
                title={t('publisher')}
                text={book.publisher}
                to={paths.similar('publisher', book.publisher)}
              />
            ) : null}
            {book.publicationYear !== null ? (
              <BookDetail title={t('enter_publication_year')} text={String(book.publicationYear)} />
            ) : null}
            {book.pages !== null ? (
              <BookDetail title={t('pages_uppercase')} text={String(book.pages)} />
            ) : null}
            {book.isbn !== null ? <BookDetail title={t('isbn')} text={book.isbn} /> : null}
            {book.olid !== null ? (
              <BookDetail title={t('open_library_ID')} text={book.olid} />
            ) : null}
          </Card>
          {hasLongTexts ? (
            <>
              {book.description ? (
                <Card>
                  <BookDetailLong title={t('description')} text={book.description} />
                </Card>
              ) : null}
              {book.myReview ? (
                <Card>
                  <BookDetailLong title={t('my_review')} text={book.myReview} />
                </Card>
              ) : null}
              {book.notes ? (
                <Card>
                  <BookDetailLong title={t('notes')} text={book.notes} />
                </Card>
              ) : null}
            </>
          ) : null}
          <Card>
            <QuotesCard book={book} />
          </Card>
          {book.versions.length > 0 ? (
            <Suspense fallback={null}>
              <Card>
                <VersionsCard
                  book={book}
                  onEmpty={(options) => statusRef.current?.focus(options)}
                />
              </Card>
            </Suspense>
          ) : null}
          <Box sx={{ mt: 1.25 }}>
            <BookDetailDateAddedUpdated
              dateAdded={book.dateAdded}
              dateModified={book.dateModified}
            />
          </Box>
        </Box>
      </Box>
      {rating && RatingDialog ? (
        <RatingDialog previous={book.rating} onCancel={() => setRating(false)} onFinish={finish} />
      ) : null}
      {rating && !RatingDialog ? (
        <Backdrop open sx={{ zIndex: 'modal' }}>
          <CircularProgress aria-label={t('bookshelf_loading')} />
        </Backdrop>
      ) : null}
    </>
  );
}
