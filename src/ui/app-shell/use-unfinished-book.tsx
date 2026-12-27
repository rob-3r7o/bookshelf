// "You didn't finish entering a book": the form that was open when the app was closed
// (plans/phase-11.md decision 8). On the pages the app starts with, and on the form itself. No page
// waits for it: what is known when the page is first drawn is a banner in it, what comes later is a
// message above it, so that nothing ever moves under the pointer. No Dart counterpart: Android
// restores an app by itself.
import { Button } from '@mui/material';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useStore } from 'zustand';
import { t } from '../../core/i18n/en';
import type { UnfinishedForm } from '../../logic/unfinished/form-snapshot';
import type { Offer } from '../../logic/unfinished/unfinished-store';
import { NoticeBanner } from '../common/notice-banner';
import { focusSx } from '../settings-screen/waiting-sx';
import { useAppStores } from './app-stores';
import { paths } from './routes';
import { useSnackbar } from './snackbar-context';

/** The message has two buttons to choose from; the next page has the banner. */
const MESSAGE_MS = 20_000;
const MESSAGE_TITLE_LENGTH = 60;

const pathOf = ({ mode, bookId }: UnfinishedForm): string => {
  if (mode === 'new') return paths.bookNew;
  return mode === 'edit' ? paths.bookEdit(bookId!) : paths.bookDuplicate(bookId!);
};

/** Router state of the form's page: the form it continues (`Continued.id`). */
export interface ContinuedArrival {
  continued: string;
}

/** The banner, or null when there is none on the page. */
export function useUnfinishedBook({
  drawn = true,
  onDiscarded,
  onContinue = (open) => open(),
  inForm = false,
}: {
  /** Whether the page shows what a banner would push down. */
  drawn?: boolean;
  /** The banner goes away with its button: the focus is to go somewhere else. */
  onDiscarded?: (event?: MouseEvent) => void;
  /** Asks or tidies up first. */
  onContinue?: (open: () => void) => void;
  /** The form takes the place of the one on screen, also in the history. */
  inForm?: boolean;
} = {}): ReactNode {
  const { unfinished } = useAppStores();
  const offer = useStore(unfinished, (s) => s.offer);
  const navigate = useNavigate();
  const { notify } = useSnackbar();
  // Decided once, when the page is first drawn. Undo brings the banner back to its own page.
  const [inPage, setInPage] = useState<boolean | null>(null);
  if (drawn && inPage === null) setInPage(offer !== null);

  const open = async ({ resume }: Offer) => {
    try {
      const next = await resume();
      if (!next) return;
      const state: ContinuedArrival = { continued: next.id };
      await navigate(pathOf(next.form), { state, replace: inForm });
    } catch (error) {
      console.error('The unfinished book could not be opened', error);
      notify(t('bookshelf_load_failed'), { replace: true });
    }
  };
  const actions = {
    goOn: (which: Offer) => onContinue(() => void open(which)),
    discard: (which: Offer, event?: MouseEvent) => {
      onDiscarded?.(event);
      const undo = which.discard();
      notify(t('bookshelf_unfinished_discarded'), {
        replace: true,
        action: { label: t('bookshelf_undo'), onClick: undo },
      });
    },
  };
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });

  const late = inPage === false ? offer : null;
  useEffect(() => {
    if (!late) return undefined;
    const title = late.form.book.title.trim();
    const short =
      title.length > MESSAGE_TITLE_LENGTH ? `${title.slice(0, MESSAGE_TITLE_LENGTH)}…` : title;
    const text = t('bookshelf_unfinished_form');
    // Taken back when the page is left: the next one has its own way to continue.
    return notify(short ? `${text}. ${t('bookshelf_unfinished_not_saved', [short])}` : text, {
      durationMs: MESSAGE_MS,
      secondAction: {
        label: t('bookshelf_unfinished_discard'),
        onClick: () => latest.current.discard(late),
      },
      action: {
        label: t('bookshelf_unfinished_continue'),
        onClick: () => latest.current.goOn(late),
      },
    });
  }, [late, notify]);

  if (!offer || late) return null;
  const title = offer.form.book.title.trim();
  return (
    <NoticeBanner
      text={t('bookshelf_unfinished_form')}
      detail={title && t('bookshelf_unfinished_not_saved', [title])}
      testId="unfinished-book"
    >
      <Button onClick={(event) => actions.discard(offer, event)} sx={focusSx}>
        {t('bookshelf_unfinished_discard')}
      </Button>
      <Button
        variant="contained"
        onClick={() => actions.goOn(offer)}
        sx={[focusSx, { '&.Mui-focusVisible': { outlineOffset: 2 } }]}
      >
        {t('bookshelf_unfinished_continue')}
      </Button>
    </NoticeBanner>
  );
}
