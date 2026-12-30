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
  Typography,
} from '@mui/material';
import { useEffect, useId, useRef, useState } from 'react';
import type { StoreApi } from 'zustand/vanilla';
import { t } from '../../core/i18n/en';
import { tm } from '../../core/i18n/merge';
import { ts } from '../../core/i18n/sync';
import type { CoversStoreState } from '../../logic/sync/covers/covers-store';
import type { CoverPair, PairAnswer } from '../../logic/sync/covers/covers-switch';
import { isolate } from '../common/rtl';
import { useOpenEditor } from '../common/use-open-editor';
import { useLayout } from '../app-shell/use-layout';
import { Announcer } from './announcer';
import { Choice } from './merge-dialog';
import type { Comparing } from './covers-part';
import { useShowMore } from './use-show-more';
import { buttonSx, rowSx } from './waiting-sx';

/** The books drawn at first, and with each "Show more". */
const PAGE = 10;
/** So many are asked for at a time: each may take up to 1 MB, and one answer holds 3. */
const AT_A_TIME = 3;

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
  const [choices, setChoices] = useState<ReadonlyMap<number, PairAnswer>>(new Map());
  const [pictures, setPictures] = useState<Pictures>(new Map());
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState('');
  const [isBusy, setBusy] = useState(false);
  const top = useRef<HTMLParagraphElement>(null);
  const { shown, list, more } = useShowMore<HTMLUListElement>(PAGE);

  const urls = useRef<string[]>([]);
  const isLoading = useRef(false);
  const isLive = useRef(true);
  useEffect(() => {
    isLive.current = true;
    const made = urls.current;
    return () => {
      isLive.current = false;
      made.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  /** The list as it is now, and a sentence about it. */
  function takeAgain(why: string) {
    const status = store.getState().status;
    const now = (of === 'pairs' ? status?.pairs : status?.left) ?? [];
    setPairs(now);
    setChoices(new Map());
    setPictures(new Map());
    setFailed(false);
    setNote(why);
    if (now.length === 0) {
      onSay(why);
      onClose();
    } else top.current?.focus();
  }

  useEffect(() => {
    if (!open || failed || isLoading.current) return;
    const next = pairs
      .slice(0, shown)
      .filter(({ id }) => !pictures.has(id))
      .slice(0, AT_A_TIME);
    if (next.length === 0) return;
    isLoading.current = true;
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
        isLoading.current = false;
        if (!isLive.current) return;
        // Not what these were about any more: the store has what is to be asked now.
        if (both === 'outdated') return takeAgain(ts('bookshelf_coversync_changed'));
        if (!both) return setFailed(true);
        setPictures((before) => {
          const all = new Map(before);
          for (const { id } of next) {
            const one = both.get(id);
            all.set(id, { mine: urlOf(one?.mine ?? null), online: urlOf(one?.online ?? null) });
          }
          return all;
        });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `takeAgain` is only for what comes back
  }, [open, pairs, shown, pictures, failed, store]);

  async function send(groups: readonly (readonly [readonly CoverPair[], PairAnswer])[]) {
    if (isBusy) return;
    setBusy(true);
    setNote('');
    let counted = 0;
    let total = 0;
    try {
      for (const [some, answer] of groups) {
        if (some.length === 0) continue;
        total += some.length;
        counted += await store.getState().answer(some, answer);
      }
    } catch (error) {
      console.warn('Covers online: not answered', error);
      setNote(ts('bookshelf_coversync_failed'));
      setBusy(false);
      return;
    }
    if (!isLive.current) return;
    setBusy(false);
    if (counted === total) {
      onSay(ts('bookshelf_coversync_answered'));
      onClose();
    } else
      takeAgain(
        counted === 0
          ? ts('bookshelf_coversync_changed')
          : ts('bookshelf_coversync_counted', [counted, total]),
      );
  }
  const all = (answer: PairAnswer) => () => void send([[pairs, answer]]);
  const chosen = pairs.filter(({ id }) => choices.has(id));
  const own = () =>
    void send(
      (['use-mine', 'use-online', 'left'] as const).map(
        (answer) => [chosen.filter(({ id }) => choices.get(id) === answer), answer] as const,
      ),
    );

  return (
    <Dialog
      open={open}
      onClose={onClose}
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
        <Announcer message={note || (failed ? ts('bookshelf_coversync_not_loaded') : '')} />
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
              aria-disabled={isBusy || undefined}
              onClick={all(answer)}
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
          {pairs.slice(0, shown).map(({ id, title }) => (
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
                options={[
                  ['use-mine', ts('bookshelf_coversync_pick_mine')],
                  ['use-online', ts('bookshelf_coversync_pick_online')],
                  ['left', ts('bookshelf_coversync_pick_left')],
                ]}
                onChange={(value) => setChoices(new Map(choices).set(id, value as PairAnswer))}
              />
            </Box>
          ))}
        </Box>
        {pairs.length > shown && (
          <Button onClick={more} sx={buttonSx}>
            {tm('bookshelf_merge_show_more', [pairs.length - shown])}
          </Button>
        )}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button autoFocus onClick={onClose} sx={buttonSx}>
          {t('bookshelf_close')}
        </Button>
        <Button
          variant="contained"
          aria-disabled={isBusy || chosen.length === 0 || undefined}
          onClick={() => {
            if (chosen.length > 0) own();
          }}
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
