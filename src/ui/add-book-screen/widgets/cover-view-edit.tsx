// Port of lib/ui/add_book_screen/widgets/cover_view_edit.dart,
// lib/ui/add_book_screen/widgets/cover_placeholder.dart and
// lib/ui/add_book_screen/widgets/edit_cover_options.dart.
// Decision 4 limits Phase 2 to two cover actions: choose a file from the device (resized to at
// most 1024 px, JPEG quality 0.9, no crop) and remove the cover. Online search, Open Library, crop
// and blurhash encoding are Phase 3, so there is no options sheet: the buttons act directly. A
// replaced cover has no blurhash until the Phase 3 backfill; a kept cover keeps its hash (the
// draft does this, see edit-book-cubit.ts).
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import DeleteIcon from '@mui/icons-material/Delete';
import { Box, Button, ButtonBase, LinearProgress, Typography } from '@mui/material';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, type StoreApi } from 'zustand';
import { t } from '../../../core/i18n/en';
import type { EditBookState } from '../../../logic/cubit/edit-book-cubit';
import { BlurHashBackground } from '../../common/blur-hash-background';
import { useCoverUrl } from '../../books-screen/use-cover-url';
import { useSnackbar } from '../../app-shell/snackbar-context';
import { resizeCoverToJpeg } from '../resize-cover';
import { ab } from '../strings';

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

export function CoverViewEdit({
  store,
  bookId,
  onPrepare,
  locked = false,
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
}) {
  const hasCover = useStore(store, (s) => s.draft.hasCover);
  const blurHash = useStore(store, (s) => s.draft.blurHash);
  const coverBytes = useStore(store, (s) => s.coverBytes);
  const saving = useStore(store, (s) => s.saving);
  const notifier = useSnackbar();
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const [preparing, setPreparing] = useState(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // A chosen file wins; otherwise the stored cover of the book being edited.
  const chosenUrl = useBytesUrl(coverBytes);
  const storedUrl = useCoverUrl(bookId ?? 0, bookId !== null && hasCover && coverBytes === null);
  const url = chosenUrl ?? storedUrl;
  const busy = preparing || saving || locked;

  async function pick(file: File | undefined) {
    if (!file) return; // the picker was cancelled
    setPreparing(true);
    const work = (async () => {
      try {
        const bytes = await resizeCoverToJpeg(file);
        // The draft takes the cover even if this view is gone; the draft belongs to the form.
        store.getState().setCover(bytes, null); // P3-9 adds the crop and the blurhash
      } catch (error) {
        console.error('Cover could not be prepared', error);
        if (alive.current) notifier.notify(ab('bookshelf_cover_unreadable'));
      } finally {
        if (alive.current) setPreparing(false);
      }
    })();
    onPrepare(work);
    await work;
  }
  const choose = () => {
    if (!busy) input.current?.click();
  };

  return (
    <Box component="section" aria-label={ab('bookshelf_cover_section')} data-testid="cover-edit">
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
          void pick(event.target.files?.[0]);
          event.target.value = ''; // choosing the same file again must fire a change
        }}
      />
      <LinearProgress
        sx={{ height: 3, visibility: preparing ? 'visible' : 'hidden', mb: 1 }}
        aria-label={ab('bookshelf_cover_preparing')}
      />
      {hasCover ? (
        <>
          <Box
            data-testid="cover-preview"
            sx={{
              position: 'relative',
              overflow: 'hidden',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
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
                }}
              />
            ) : null}
          </Box>
          <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap' }}>
            <Button
              variant="outlined"
              startIcon={<AddPhotoAlternateIcon />}
              onClick={choose}
              aria-disabled={busy}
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
          onClick={choose}
          aria-disabled={busy}
          data-testid="cover-add"
          sx={{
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
          <AddPhotoAlternateIcon color="primary" />
          <Typography component="span">{t('click_to_add_cover')}</Typography>
        </ButtonBase>
      )}
    </Box>
  );
}
