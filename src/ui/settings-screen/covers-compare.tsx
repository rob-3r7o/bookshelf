// Both pictures of each book that has another one here than online, and the answer to it
// (plans/sync/covers-screens.md). The answer counts for the pairs that were shown; what has changed
// meanwhile comes back with a sentence.
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  DialogContentText,
  LinearProgress,
  Typography,
} from '@mui/material';
import { useEffect, useId, useRef, useState } from 'react';
import type { StoreApi } from 'zustand/vanilla';
import { t } from '../../core/i18n/en';
import { ts } from '../../core/i18n/sync';
import type { CoversStoreState } from '../../logic/sync/covers/covers-store';
import type { CoverPair, PairAnswer } from '../../logic/sync/covers/covers-switch';
import { isolate } from '../common/rtl';
import { useOpenEditor } from '../common/use-open-editor';
import { useLayout } from '../app-shell/use-layout';
import { Announcer } from './announcer';
import { Choice } from './merge-dialog';
import type { Comparing } from './covers-part';
import { buttonSx, rowSx } from './waiting-sx';

/** So many books are on a page, and only their pictures are kept. */
const PAGE = 10;
/** So many are asked for at a time: each may take up to 1 MB, and one answer holds 3. */
const AT_A_TIME = 3;

const PICKS = {
  'use-mine': 'bookshelf_coversync_pick_mine',
  'use-online': 'bookshelf_coversync_pick_online',
  left: 'bookshelf_coversync_pick_left',
} as const satisfies Record<PairAnswer, string>;
const ANSWERS = Object.keys(PICKS) as PairAnswer[];

/** Object URLs; null: there is no picture to show. */
type Pictures = ReadonlyMap<number, { mine: string | null; online: string | null }>;

export function CompareCovers({
  open,
  of,
  first,
  store,
  onClose,
  onClosed,
  onSay,
}: {
  open: boolean;
  of: Comparing;
  /** The pairs that were there when it was opened. */
  first: readonly CoverPair[];
  store: StoreApi<CoversStoreState>;
  onClose: () => void;
  onClosed: () => void;
  onSay: (text: string) => void;
}) {
  useOpenEditor(open);
  const titleId = useId();
  // As the app's other dialogs with pictures: the whole screen of a phone.
  const isPhone = useLayout() === 'phone';
  const [pairs, setPairs] = useState(first);
  const [page, setPage] = useState(0);
  const [choices, setChoices] = useState<ReadonlyMap<number, PairAnswer>>(new Map());
  const [pictures, setPictures] = useState<Pictures>(new Map());
  const [failed, setFailed] = useState(false);
  /** Written on top: what was shown is not what is asked any more. */
  const [note, setNote] = useState('');
  /** Read out only. */
  const [said, setSaid] = useState('');
  const [isSaving, setSaving] = useState(false);
  const top = useRef<HTMLParagraphElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const turned = useRef(false);
  const visible = pairs.slice(page * PAGE, (page + 1) * PAGE);

  // Only the pictures on the page are held: a library can have 2,000 books.
  const urls = useRef<string[]>([]);
  const dropPictures = () => {
    urls.current.splice(0).forEach((url) => URL.revokeObjectURL(url));
    setPictures(new Map());
    setFailed(false);
  };
  const isLive = useRef(true);
  useEffect(() => {
    isLive.current = true;
    const made = urls.current;
    return () => {
      isLive.current = false;
      made.splice(0).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  /** The list as it is now, and a sentence about it. */
  function takeAgain(why: string) {
    const status = store.getState().status;
    const now = (of === 'pairs' ? status?.pairs : status?.left) ?? [];
    setPairs(now);
    setPage(0);
    setChoices(new Map());
    dropPictures();
    setSaid('');
    setNote(why);
    if (now.length === 0) {
      onSay(why);
      onClose();
    } else top.current?.focus();
  }

  useEffect(() => {
    if (!open || failed) return;
    const next = pairs
      .slice(page * PAGE, (page + 1) * PAGE)
      .filter(({ id }) => !pictures.has(id))
      .slice(0, AT_A_TIME);
    if (next.length === 0) return;
    /** Not any more once the page is left. */
    let isWanted = true;
    const urlOf = (bytes: Uint8Array | null) => {
      if (!bytes) return null;
      const url = URL.createObjectURL(
        new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }),
      );
      urls.current.push(url);
      return url;
    };
    void store
      .getState()
      .pictures(next)
      .catch((error: unknown) => {
        console.warn('Covers online: pictures not read', error);
        return null;
      })
      .then((both) => {
        if (!isLive.current) return;
        // Not what these were about any more: the store has what is to be asked now.
        if (both === 'outdated') return takeAgain(ts('bookshelf_coversync_changed'));
        if (!isWanted) return;
        if (!both) return setFailed(true);
        const added = next.map(({ id }) => {
          const one = both.get(id);
          return [
            id,
            { mine: urlOf(one?.mine ?? null), online: urlOf(one?.online ?? null) },
          ] as const;
        });
        setPictures((before) => new Map([...before, ...added]));
      });
    return () => {
      isWanted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `takeAgain` is only for what comes back
  }, [open, pairs, page, pictures, failed, store]);

  // The new page is read from its first book on.
  useEffect(() => {
    if (!turned.current) return;
    turned.current = false;
    const book = list.current?.firstElementChild as HTMLElement | null;
    // From its top: the dialog is still scrolled to where the page before ended.
    book?.scrollIntoView?.({ block: 'start' });
    book?.focus({ preventScroll: true });
  }, [page]);

  const pages = Math.ceil(pairs.length / PAGE);
  const rangeOf = (at: number) =>
    ts('bookshelf_coversync_range', [
      at * PAGE + 1,
      Math.min(pairs.length, (at + 1) * PAGE),
      pairs.length,
    ]);
  function turn(to: number) {
    if (isSaving || to < 0 || to >= pages) return;
    turned.current = true;
    dropPictures();
    setPage(to);
    setNote('');
    setSaid(rangeOf(to));
  }

  /** Only chosen: nothing is answered before it is saved. */
  function selectAll(answer: PairAnswer) {
    if (isSaving) return;
    setChoices(new Map(pairs.map(({ id }) => [id, answer])));
    setNote('');
    setSaid(ts('bookshelf_coversync_selected', [pairs.length, ts(PICKS[answer])]));
  }

  const chosen = pairs.filter(({ id }) => choices.has(id));
  // A cover is not replaced by one that the reader could not see yet; leaving replaces nothing.
  const isSeen = !failed && visible.every(({ id }) => pictures.has(id));
  const canSave =
    !isSaving &&
    chosen.length > 0 &&
    (isSeen || chosen.every(({ id }) => choices.get(id) === 'left'));

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setNote('');
    setSaid(ts('bookshelf_coversync_saving'));
    let counted = 0;
    try {
      for (const answer of ANSWERS) {
        const some = chosen.filter(({ id }) => choices.get(id) === answer);
        if (some.length > 0) counted += await store.getState().answer(some, answer);
      }
    } catch (error) {
      console.warn('Covers online: not answered', error);
      setNote(ts('bookshelf_coversync_failed'));
      setSaving(false);
      return;
    }
    if (!isLive.current) return;
    setSaving(false);
    if (counted === chosen.length) {
      onSay(ts('bookshelf_coversync_answered'));
      onClose();
    } else
      takeAgain(
        counted === 0
          ? ts('bookshelf_coversync_changed')
          : ts('bookshelf_coversync_counted', [counted, chosen.length]),
      );
  }
  /** Not while it saves: how it went would not be heard. */
  const close = () => {
    if (!isSaving) onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      aria-labelledby={titleId}
      slotProps={{ transition: { onExited: onClosed } }}
      fullScreen={isPhone}
      fullWidth
      maxWidth="sm"
      data-testid="covers-compare"
    >
      <DialogTitle id={titleId} sx={{ overflowWrap: 'anywhere' }}>
        {ts('bookshelf_coversync_compare_title')}
      </DialogTitle>
      <DialogContent sx={{ overflowWrap: 'anywhere' }}>
        <Announcer message={note || (failed ? ts('bookshelf_coversync_not_loaded') : '') || said} />
        <DialogContentText ref={top} tabIndex={-1} sx={{ outline: 'none' }}>
          {ts('bookshelf_coversync_compare_how')}
        </DialogContentText>
        {note && <Typography sx={{ mt: 1, fontWeight: 'bold' }}>{note}</Typography>}
        <Box sx={rowSx}>
          {(
            [
              ['use-online', 'bookshelf_coversync_all_online'],
              ['use-mine', 'bookshelf_coversync_all_mine'],
              ['left', 'bookshelf_coversync_all_left'],
            ] as const
          ).map(([answer, text]) => (
            <Button
              key={answer}
              variant="outlined"
              aria-disabled={isSaving || undefined}
              onClick={() => selectAll(answer)}
              sx={buttonSx}
            >
              {ts(text)}
            </Button>
          ))}
        </Box>
        {failed && (
          <Box sx={{ mt: 2 }}>
            <Typography>{ts('bookshelf_coversync_not_loaded')}</Typography>
            <Button
              variant="outlined"
              onClick={() => setFailed(false)}
              sx={[...buttonSx, { mt: 1 }]}
            >
              {t('try_again')}
            </Button>
          </Box>
        )}
        <Box component="ul" ref={list} sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {visible.map(({ id, title }) => (
            <Box component="li" tabIndex={-1} key={id} sx={{ mt: 3 }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                <Picture
                  url={pictures.get(id)?.mine}
                  caption={ts('bookshelf_coversync_here')}
                  alt={ts('bookshelf_coversync_alt_here', [isolate(title)])}
                />
                <Picture
                  url={pictures.get(id)?.online}
                  caption={ts('bookshelf_coversync_online')}
                  alt={ts('bookshelf_coversync_alt_online', [isolate(title)])}
                />
              </Box>
              <Typography sx={{ mt: 1, fontWeight: 'bold' }}>{isolate(title)}</Typography>
              <Choice
                label={title}
                hideLabel
                value={choices.get(id) ?? ''}
                options={ANSWERS.map((answer) => [answer, ts(PICKS[answer])] as const)}
                onChange={(value) => {
                  if (!isSaving) setChoices(new Map(choices).set(id, value as PairAnswer));
                }}
              />
            </Box>
          ))}
        </Box>
        {pages > 1 && (
          <Box sx={[rowSx, { alignItems: 'center' }]}>
            <Button
              variant="outlined"
              aria-disabled={isSaving || page === 0 || undefined}
              onClick={() => turn(page - 1)}
              sx={buttonSx}
            >
              {ts('bookshelf_coversync_previous')}
            </Button>
            <Typography>{rangeOf(page)}</Typography>
            <Button
              variant="outlined"
              aria-disabled={isSaving || page === pages - 1 || undefined}
              onClick={() => turn(page + 1)}
              sx={buttonSx}
            >
              {ts('bookshelf_coversync_next')}
            </Button>
          </Box>
        )}
      </DialogContent>
      {isSaving && <LinearProgress aria-label={ts('bookshelf_coversync_saving')} />}
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button autoFocus aria-disabled={isSaving || undefined} onClick={close} sx={buttonSx}>
          {t('bookshelf_close')}
        </Button>
        <Button
          variant="contained"
          aria-disabled={!canSave || undefined}
          onClick={() => void save()}
          sx={buttonSx}
        >
          {ts('bookshelf_coversync_apply', [chosen.length])}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function Picture({
  url,
  caption,
  alt,
}: {
  /** Undefined: not read yet. */
  url: string | null | undefined;
  caption: string;
  alt: string;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const isShown = url && broken !== url;
  return (
    <Box component="figure" sx={{ m: 0, minWidth: 0 }}>
      <Box
        sx={{
          aspectRatio: '2 / 3',
          maxHeight: 260,
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: 1,
          borderColor: 'divider',
          borderRadius: 1,
          overflow: 'hidden',
        }}
      >
        {isShown ? (
          <Box
            component="img"
            src={url}
            alt={alt}
            onError={() => setBroken(url)}
            sx={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        ) : (
          <Typography variant="body2" color="text.secondary" sx={{ p: 1, textAlign: 'center' }}>
            {ts(
              url === undefined ? 'bookshelf_coversync_loading' : 'bookshelf_coversync_no_picture',
            )}
          </Typography>
        )}
      </Box>
      <Typography component="figcaption" variant="body2" sx={{ mt: 0.5, textAlign: 'center' }}>
        {caption}
      </Typography>
    </Box>
  );
}
