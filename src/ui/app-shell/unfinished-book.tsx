// "You have an unfinished book": the form that was open when the app was closed
// (plans/phase-11.md decision 8). On the pages the app starts with, and on the form itself. No Dart
// counterpart: Android restores an app by itself.
import { Button } from '@mui/material';
import { useNavigate } from 'react-router';
import { useStore } from 'zustand';
import { t } from '../../core/i18n/en';
import type { UnfinishedForm } from '../../logic/unfinished/form-snapshot';
import { NoticeBanner } from '../common/notice-banner';
import { focusSx } from '../settings-screen/waiting-sx';
import { useAppStores } from './app-stores';
import { paths } from './routes';
import { useSnackbar } from './snackbar-context';

const pathOf = ({ mode, bookId }: UnfinishedForm): string => {
  if (mode === 'new') return paths.bookNew;
  return mode === 'edit' ? paths.bookEdit(bookId!) : paths.bookDuplicate(bookId!);
};

/** Router state of the form's page: the form it continues (`Continued.id`). */
export interface ContinuedArrival {
  continued: string;
}

export function UnfinishedBook({
  onDiscarded,
  onContinue = (open) => open(),
  inForm = false,
}: {
  /** The banner has gone away with its button: the focus is to go somewhere else. */
  onDiscarded?: () => void;
  /** Asks or tidies up first. */
  onContinue?: (open: () => void) => void;
  /** The form takes the place of the one on screen, also in the history. */
  inForm?: boolean;
}) {
  const { unfinished } = useAppStores();
  const offer = useStore(unfinished, (s) => s.offer);
  const navigate = useNavigate();
  const { notify } = useSnackbar();
  if (!offer) return null;

  const open = async () => {
    try {
      const next = await offer.resume();
      if (!next) return;
      const state: ContinuedArrival = { continued: next.id };
      await navigate(pathOf(next.form), { state, replace: inForm });
    } catch (error) {
      console.error('The unfinished book could not be opened', error);
      notify(t('bookshelf_load_failed'), { replace: true });
    }
  };
  const discard = () => {
    onDiscarded?.();
    const undo = offer.discard();
    notify(t('bookshelf_unfinished_discarded'), {
      replace: true,
      action: { label: t('bookshelf_undo'), onClick: undo },
    });
  };
  const title = offer.form.book.title.trim();
  return (
    <NoticeBanner
      text={t('bookshelf_unfinished_form')}
      detail={title && t('bookshelf_unfinished_not_saved', [title])}
      testId="unfinished-book"
    >
      <Button onClick={discard} sx={focusSx}>
        {t('bookshelf_unfinished_discard')}
      </Button>
      <Button
        variant="contained"
        onClick={() => onContinue(() => void open())}
        sx={[focusSx, { '&.Mui-focusVisible': { outlineOffset: 2 } }]}
      >
        {t('bookshelf_unfinished_continue')}
      </Button>
    </NoticeBanner>
  );
}
