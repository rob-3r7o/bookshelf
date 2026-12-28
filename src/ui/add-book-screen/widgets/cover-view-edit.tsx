// Port of lib/ui/add_book_screen/widgets/cover_view_edit.dart,
// lib/ui/add_book_screen/widgets/cover_placeholder.dart and
// lib/ui/add_book_screen/widgets/edit_cover_options.dart (plans/phase-3.md decision 2, contract 10).
// The cover (or the "Click to add cover" placeholder) and "Change cover" open the options: a menu
// anchored to the button from 600 px, a bottom sheet below. Items: Load from device (always opens
// the crop editor first), Get cover from Open Library by the draft's ISBN (not cropped, like
// Dart), Search online for the cover (a dialog of its own, cover-search-dialog.tsx; not cropped
// either, but a picture pasted or dropped there is), Covers from other editions (a picker of the
// covers of the book's other editions on Open Library, not cropped either; P3-15), Edit current
// cover (only with a cover). Remove stays a separate button. A cover being downloaded (the
// prefill's or one the user asked for) shows a spinner on the cover.
// Deviations from Dart: "Search online for the cover" shows no DuckDuckGo results, which a web page
// may not read, but asks shops and catalogues itself and opens the engine's page in a new tab
// (plans/phase-11.md); an image can also be dropped on the cover or pasted while the cover section
// has focus (desktop), and both open the crop editor; offline is reported without a request;
// a picture can come from another app's "Share" (use-shared-cover.ts).
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import CloudDownloadIcon from '@mui/icons-material/CloudDownload';
import CropIcon from '@mui/icons-material/Crop';
import DeleteIcon from '@mui/icons-material/Delete';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import ImageSearchIcon from '@mui/icons-material/ImageSearch';
import PhotoLibraryIcon from '@mui/icons-material/PhotoLibrary';
import {
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  LinearProgress,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Typography,
} from '@mui/material';
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useStore, type StoreApi } from 'zustand';
import { t } from '../../../core/i18n/en';
import { encodeBlurHash } from '../../../core/helpers/blur-hash-encode';
import type { CoverJobAnswer } from '../../../logic/covers/cover-job';
import type { CoverProblems } from '../cover-search-dialog';
import type { EditBookState } from '../../../logic/cubit/edit-book-cubit';
import { downloadCover, type CoverTarget } from '../../../logic/open-library/download-cover';
import type { FormSaver } from '../../../logic/unfinished/form-saver';
import { hasCoverWorkLead } from '../../../logic/open-library/resolve-cover-work';
import type { ServiceFailure } from '../../../resources/open-library-service';
import { ResponsiveMenu } from '../../app-shell/responsive-menu';
import { useRepository } from '../../app-shell/use-repository';
import { useSnackbar } from '../../app-shell/snackbar-context';
import { BlurHashBackground } from '../../common/blur-hash-background';
import { olFailureKey } from '../../common/ol-failure-text';
import { useOnline } from '../../common/use-online';
import { useCoverUrl } from '../../books-screen/use-cover-url';
import { CoverEditionsDialog } from '../cover-editions-dialog';
import { ab } from '../strings';
import { useSharedCover } from '../use-shared-cover';

// The crop editor and `react-image-crop` load the first time a picture is chosen.
const CropDialog = lazy(() => import('../crop-dialog'));
// The online search, with its sources, loads the first time it is opened.
const CoverSearchDialog = lazy(() => import('../cover-search-dialog'));

const PREVIEW_HEIGHT = { xs: 'min(46dvh, 300px)', md: 'min(60dvh, 440px)' };

/** An object URL for bytes the user just chose; revoked when they change or the screen closes. */
function useBytesUrl(bytes: Uint8Array | null): string | null {
  const url = useMemo(
    () =>
      bytes === null
        ? null
        : URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })),
    [bytes],
  );
  useEffect(() => {
    if (url === null) return undefined;
    return () => URL.revokeObjectURL(url);
  }, [url]);
  return url;
}

/** Reports a chunk that could not be loaded (rare: the app is precached). */
class LoadBoundary extends Component<
  { onError: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error('A part of the cover section could not be loaded', error);
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Over the page while a dialog's chunk loads. */
function Loading({ label }: { label: string }) {
  return (
    <Box
      role="status"
      aria-label={label}
      sx={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', zIndex: 1300 }}
    >
      <CircularProgress />
    </Box>
  );
}

/** The first image of a drop or paste, if any. */
function imageOf(list: DataTransfer | null): File | undefined {
  return Array.from(list?.files ?? []).find((file) => file.type.startsWith('image/'));
}

export function CoverViewEdit({
  store,
  bookId,
  onPrepare,
  locked = false,
  onLeaving,
  onceKept,
}: {
  store: StoreApi<EditBookState>;
  /** The form is locked (saving, waiting for a cover, reloading): no cover changes. */
  locked?: boolean;
  /**
   * Called with a promise (never rejects) that settles when a chosen file has been turned into
   * the draft's cover, or has failed. The form saves and leaves only after it (review of P2-10).
   */
  onPrepare: (done: Promise<void>) => void;
  /** The id of the stored book (edit mode); null for new and duplicated books. */
  bookId: number | null;
  /** The reader is about to leave for a search engine, from the online search. */
  onLeaving: () => void;
  /** `FormSaver.onceKept` of the form. */
  onceKept: FormSaver['onceKept'];
}) {
  const repo = useRepository();
  const hasCover = useStore(store, (s) => s.draft.hasCover);
  const blurHash = useStore(store, (s) => s.draft.blurHash);
  const coverBytes = useStore(store, (s) => s.coverBytes);
  const saving = useStore(store, (s) => s.saving);
  const downloading = useStore(store, (s) => s.coverJob === 'downloading');
  const notifier = useSnackbar();
  const online = useOnline();
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const trigger = useRef<HTMLElement | null>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  // The user has opened the options or a picture: the focus is theirs to be kept.
  const used = useRef(false);
  const [preparing, setPreparing] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  /** The picture the crop editor is open on, and its token if another app shared it. */
  const [crop, setCrop] = useState<{ source: Blob; token: string | null } | null>(null);
  /** The ids the editions picker was opened with (a snapshot: the draft may change under it). */
  const [picker, setPicker] = useState<{ olid: string | null; isbn: string | null } | null>(null);
  /** What the online search was opened with (a snapshot too). */
  const [search, setSearch] = useState<{
    isbn: string | null;
    title: string;
    author: string;
  } | null>(null);
  // Bumped to move focus back to the cover button once a render has made it exist again.
  const [refocus, setRefocus] = useState(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Focus goes back to the button that opened the options (or, when that was the placeholder and
  // a cover now stands there, to "Change cover") once a render has made it exist again.
  useEffect(() => {
    if (refocus === 0) return;
    (trigger.current?.isConnected
      ? trigger.current
      : (changeButton.current ?? addButton.current)
    )?.focus();
  }, [refocus]);
  // A cover arrived (Open Library, or a crop that finished after the editor closed) and removed
  // the placeholder that held the focus: "Change cover" takes it, if the user was using the cover.
  useEffect(() => {
    const focus = document.activeElement;
    if (hasCover && used.current && (!focus || focus === document.body)) {
      changeButton.current?.focus();
    }
  }, [hasCover]);

  // A chosen file wins; otherwise the stored cover of the book being edited.
  const chosenUrl = useBytesUrl(coverBytes);
  const storedUrl = useCoverUrl(bookId ?? 0, bookId !== null && hasCover && coverBytes === null);
  const url = chosenUrl ?? storedUrl;
  const busy = preparing || saving || locked;
  const menuOpen = menuAnchor !== null;

  function openOptions(event: React.MouseEvent<HTMLElement>) {
    if (busy) return;
    used.current = true;
    trigger.current = event.currentTarget;
    setMenuAnchor(event.currentTarget);
  }
  const closeMenu = () => setMenuAnchor(null);
  const closeCrop = () => {
    setCrop(null);
    setRefocus((n) => n + 1);
  };
  const cancelCrop = () => {
    closeCrop();
    if (crop?.token) endShared(crop.token);
  };
  /** Every picture from the device (picker, drop, paste) is cropped before it becomes the cover. */
  const openCrop = (file: Blob | undefined, token: string | null = null) => {
    if (file && !busy) {
      used.current = true;
      store.getState().beginUserCoverAction();
      setCrop({ source: file, token });
    }
  };
  // A picture that another app shared with Bookshelf for this book.
  const { endShared } = useSharedCover({ isBusy: busy || crop !== null, onPicture: openCrop });

  function loadFromDevice() {
    closeMenu();
    input.current?.click();
  }

  async function editCurrent() {
    closeMenu();
    store.getState().beginUserCoverAction();
    setPreparing(true);
    try {
      const bytes = await store.getState().currentCoverBytes(repo);
      if (!alive.current) return;
      if (bytes === null) notifier.notify(t('bookshelf_cover_load_failed'));
      else openCrop(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }));
    } catch (error) {
      console.error('The current cover could not be read', error);
      if (alive.current) notifier.notify(t('bookshelf_cover_load_failed'));
    } finally {
      if (alive.current) setPreparing(false);
    }
  }

  /** Runs a user's cover action and reports what went wrong, in Open Library's words if none. */
  async function runCover(
    job: (signal: AbortSignal) => Promise<CoverJobAnswer>,
    problems?: CoverProblems,
  ) {
    // A user's cover action: it supersedes the prefill's download and any earlier request.
    const result = await store.getState().runCoverJob(job, { userAction: true });
    if (!alive.current) return;
    if (result.kind === 'not-found') {
      notifier.notify(problems?.unusable ?? t('cover_not_found_in_ol'), { replace: true });
    } else if (result.kind === 'failed') {
      const failure = {
        reason: (result.reason ?? 'bad-data') as ServiceFailure,
        offline: result.offline,
      };
      notifier.notify(problems?.downloadFailed ?? t(olFailureKey(failure)), { replace: true });
    }
  }

  const downloadCoverFor = (target: CoverTarget) =>
    runCover(async (signal) => {
      const found = await downloadCover(target, { signal });
      if (found.kind === 'found') return { kind: 'found', cover: found };
      if (found.kind === 'not-found') return { kind: 'not-found' };
      return { kind: 'failed', offline: found.offline, reason: found.reason };
    });

  async function fromOpenLibrary() {
    closeMenu();
    const isbn = store.getState().draft.isbn?.trim() ?? '';
    if (isbn === '') {
      notifier.notify(t('isbn_cannot_be_empty'), { replace: true });
      return;
    }
    if (!online) {
      notifier.notify(t('bookshelf_ol_offline'), { replace: true });
      return;
    }
    await downloadCoverFor({ isbn });
  }

  function fromOtherEditions() {
    closeMenu();
    const { olid, isbn } = store.getState().draft;
    if (!hasCoverWorkLead({ olid, isbn })) {
      notifier.notify(t('bookshelf_cover_editions_no_id'), { replace: true });
      return;
    }
    used.current = true;
    setPicker({ olid, isbn });
  }
  const closePicker = () => {
    setPicker(null);
    setRefocus((n) => n + 1);
  };
  async function chooseEditionCover(coverId: number) {
    closePicker();
    await downloadCoverFor({ coverId });
  }

  function searchOnline() {
    closeMenu();
    const { isbn, title, author } = store.getState().draft;
    used.current = true;
    setSearch({ isbn: isbn?.trim() || null, title, author });
  }
  const closeSearch = () => {
    setSearch(null);
    setRefocus((n) => n + 1);
  };

  /** The editor's JPEG becomes the draft's cover, with its blurhash. */
  function applyCrop(bytes: Uint8Array) {
    const token = crop?.token;
    closeCrop();
    setPreparing(true);
    const work = (async () => {
      try {
        const hash = await encodeBlurHash(bytes);
        // The draft takes the cover even if this view is gone; the draft belongs to the form.
        store.getState().setCover(bytes, hash);
        // Until then the picture that was shared is the only one there is on the disk.
        if (token) onceKept((isOpen) => endShared(token, isOpen));
      } catch (error) {
        console.error('Cover could not be prepared', error);
        if (alive.current) notifier.notify(ab('bookshelf_cover_unreadable'));
      } finally {
        if (alive.current) setPreparing(false);
      }
    })();
    onPrepare(work);
  }

  function unreadable() {
    closeCrop();
    notifier.notify(ab('bookshelf_cover_unreadable'));
  }

  const spinner = downloading ? (
    <CircularProgress
      size={36}
      aria-label={t('bookshelf_cover_downloading')}
      data-testid="cover-downloading"
      sx={{ position: 'absolute', inset: 0, m: 'auto', zIndex: 1 }}
    />
  ) : null;

  return (
    <Box
      component="section"
      aria-label={ab('bookshelf_cover_section')}
      data-testid="cover-edit"
      aria-busy={downloading || undefined}
      onDragOver={(event) => {
        if (!busy && Array.from(event.dataTransfer.items).some((i) => i.kind === 'file')) {
          event.preventDefault(); // allows the drop
          event.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={(event) => {
        const file = imageOf(event.dataTransfer);
        if (!file) return;
        event.preventDefault();
        openCrop(file);
      }}
      onPaste={(event) => {
        const file = imageOf(event.clipboardData);
        if (!file) return;
        event.preventDefault();
        openCrop(file);
      }}
    >
      <Box
        component="input"
        ref={input}
        type="file"
        accept="image/*"
        hidden
        tabIndex={-1}
        aria-hidden="true"
        data-testid="cover-file-input"
        onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
          openCrop(event.target.files?.[0]);
          event.target.value = ''; // choosing the same file again must fire a change
        }}
      />
      {/* Its place stays; a hidden bar would go on moving as long as the form is open. */}
      <Box sx={{ height: 3, mb: 1 }}>
        {preparing ? (
          <LinearProgress sx={{ height: 3 }} aria-label={ab('bookshelf_cover_preparing')} />
        ) : null}
      </Box>
      {hasCover ? (
        <>
          <ButtonBase
            component="div"
            tabIndex={-1} // the keyboard uses "Change cover" below; this is the mouse and touch target
            onClick={openOptions}
            aria-disabled={busy}
            data-testid="cover-preview"
            sx={{
              position: 'relative',
              overflow: 'hidden',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              width: '100%',
              p: 2,
              borderRadius: 3,
              bgcolor: 'action.hover',
              height: PREVIEW_HEIGHT,
            }}
          >
            {blurHash !== null ? <BlurHashBackground blurHash={blurHash} opacity={0.6} /> : null}
            {url !== null ? (
              <Box
                component="img"
                src={url}
                alt={ab('bookshelf_cover_preview')}
                data-testid="cover-image"
                sx={{
                  position: 'relative',
                  maxWidth: '100%',
                  maxHeight: '100%',
                  objectFit: 'contain',
                  borderRadius: '10px',
                  opacity: downloading ? 0.4 : 1,
                }}
              />
            ) : null}
            {spinner}
          </ButtonBase>
          <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap' }}>
            <Button
              ref={changeButton}
              variant="outlined"
              startIcon={<AddPhotoAlternateIcon />}
              onClick={openOptions}
              aria-disabled={busy}
              aria-haspopup="true"
              aria-expanded={menuOpen || undefined}
              sx={{ flex: 1 }}
              data-testid="cover-change"
            >
              {ab('bookshelf_change_cover')}
            </Button>
            <Button
              color="error"
              variant="outlined"
              startIcon={<DeleteIcon />}
              onClick={() => !busy && store.getState().removeCover()}
              aria-disabled={busy}
              sx={{ flex: 1 }}
              data-testid="cover-remove"
            >
              {t('bookshelf_remove_cover')}
            </Button>
          </Box>
        </>
      ) : (
        <ButtonBase
          ref={addButton}
          onClick={openOptions}
          aria-disabled={busy}
          aria-haspopup="true"
          aria-expanded={menuOpen || undefined}
          data-testid="cover-add"
          sx={{
            position: 'relative',
            width: '100%',
            minHeight: 100,
            gap: 1.5,
            borderRadius: 3,
            border: '2px dashed',
            borderColor: 'divider',
            bgcolor: 'action.hover',
            color: 'text.primary',
            px: 2,
          }}
        >
          <AddPhotoAlternateIcon color="primary" sx={{ opacity: downloading ? 0.3 : 1 }} />
          <Typography component="span" sx={{ opacity: downloading ? 0.3 : 1 }}>
            {t('click_to_add_cover')}
          </Typography>
          {spinner}
        </ButtonBase>
      )}

      <ResponsiveMenu
        open={menuOpen}
        onClose={closeMenu}
        anchorEl={menuAnchor}
        title={t('bookshelf_cover_options')}
        data-testid="cover-options"
      >
        {[
          <MenuItem
            key="device"
            onClick={loadFromDevice}
            sx={{ whiteSpace: 'normal' }}
            data-testid="cover-option-device"
          >
            <ListItemIcon>
              <FolderOpenIcon />
            </ListItemIcon>
            <ListItemText>{t('load_cover_from_phone')}</ListItemText>
          </MenuItem>,
          <MenuItem
            key="open-library"
            onClick={() => void fromOpenLibrary()}
            sx={{ whiteSpace: 'normal' }}
            data-testid="cover-option-open-library"
          >
            <ListItemIcon>
              <CloudDownloadIcon />
            </ListItemIcon>
            <ListItemText>{t('get_cover_from_open_library')}</ListItemText>
          </MenuItem>,
          <MenuItem
            key="search"
            onClick={searchOnline}
            sx={{ whiteSpace: 'normal' }}
            data-testid="cover-option-search"
          >
            <ListItemIcon>
              <ImageSearchIcon />
            </ListItemIcon>
            <ListItemText>{t('search_online_for_cover')}</ListItemText>
          </MenuItem>,
          <MenuItem
            key="editions"
            onClick={fromOtherEditions}
            sx={{ whiteSpace: 'normal' }}
            data-testid="cover-option-editions"
          >
            <ListItemIcon>
              <PhotoLibraryIcon />
            </ListItemIcon>
            <ListItemText>{t('bookshelf_cover_editions')}</ListItemText>
          </MenuItem>,
          ...(hasCover
            ? [
                <MenuItem
                  key="edit"
                  onClick={() => void editCurrent()}
                  sx={{ whiteSpace: 'normal' }}
                  data-testid="cover-option-edit"
                >
                  <ListItemIcon>
                    <CropIcon />
                  </ListItemIcon>
                  <ListItemText>{t('edit_current_cover')}</ListItemText>
                </MenuItem>,
              ]
            : []),
        ]}
      </ResponsiveMenu>

      {picker !== null ? (
        <CoverEditionsDialog
          olid={picker.olid}
          isbn={picker.isbn}
          onClose={closePicker}
          onChoose={(coverId) => void chooseEditionCover(coverId)}
        />
      ) : null}

      {search !== null ? (
        <LoadBoundary
          onError={() => {
            closeSearch();
            notifier.notify(t('bookshelf_screen_load_failed'), { replace: true });
          }}
        >
          <Suspense fallback={<Loading label={t('search_online_for_cover')} />}>
            <CoverSearchDialog
              {...search}
              onClose={closeSearch}
              onChoose={(job, problems) => {
                closeSearch();
                void runCover(job, problems);
              }}
              onPicture={(picture) => {
                setSearch(null); // the crop editor takes the focus, and gives it back
                openCrop(picture);
              }}
              onLeaving={onLeaving}
            />
          </Suspense>
        </LoadBoundary>
      ) : null}

      {crop !== null ? (
        <LoadBoundary onError={unreadable}>
          <Suspense fallback={<Loading label={t('bookshelf_crop_loading')} />}>
            <CropDialog
              source={crop.source}
              onCancel={cancelCrop}
              onApply={applyCrop}
              onError={unreadable}
            />
          </Suspense>
        </LoadBoundary>
      ) : null}
    </Box>
  );
}
