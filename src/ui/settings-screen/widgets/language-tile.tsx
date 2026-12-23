// Port of `_buildLanguageSetting`, `_showLanguageDialog` and `_buildLanguageButtons`
// (lib/ui/settings_screen/settings_screen.dart) and
// lib/ui/settings_screen/widgets/language_button.dart.
import LanguageIcon from '@mui/icons-material/Language';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../../core/i18n/en';
import { LANGUAGES } from '../../../core/i18n/languages';
import { useSnackbar } from '../../app-shell/snackbar-context';
import { useLanguage, useLanguageStore } from '../../language-context';
import { ChoiceDialog, Tile } from '../settings-parts';

// A new language draws the page again, which drops the focus: the new tile takes it back.
let returnFocus = false;

export function LanguageTile() {
  const store = useLanguageStore();
  const { notify } = useSnackbar();
  const choice = useLanguage((s) => s.choice);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const name = LANGUAGES.find(({ tag }) => tag === choice)?.name ?? t('default_locale');

  useEffect(() => {
    if (!returnFocus) return;
    returnFocus = false;
    button.current?.focus();
  }, []);

  const choose = async (value: string | null) => {
    const before = store.getState().active;
    returnFocus = true;
    const done = await store.getState().choose(value);
    if (!done) notify(t('bookshelf_language_load_failed'));
    // Same language as before: nothing is drawn again, the dialog itself returns the focus.
    if (store.getState().active === before) returnFocus = false;
  };

  return (
    <>
      <Tile
        icon={<LanguageIcon />}
        title={t('language')}
        description={name}
        buttonRef={button}
        onClick={() => setOpen(true)}
      />
      <ChoiceDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('select_language')}
        choices={[
          { value: null, label: t('default_locale') },
          ...LANGUAGES.map(({ tag, name: label }) => ({ value: tag, label, lang: tag })),
        ]}
        current={choice}
        onChoose={(value) => void choose(value)}
      />
    </>
  );
}
