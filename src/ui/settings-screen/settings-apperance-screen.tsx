// Port of lib/ui/settings_screen/settings_apperance_screen.dart.
// Deviations: choosing the dark style keeps the theme mode (plans/phase-5a.md, decision 6); no
// Material You; a font is shown in its own letters only once it is loaded, and the screen says when
// the chosen one is still loading, not available offline, or could not be loaded (contract 3).
import ColorLensIcon from '@mui/icons-material/ColorLens';
import ContrastIcon from '@mui/icons-material/Contrast';
import FontDownloadIcon from '@mui/icons-material/FontDownload';
import StarIcon from '@mui/icons-material/Star';
import SunnyIcon from '@mui/icons-material/Sunny';
import { Box, List } from '@mui/material';
import { useState } from 'react';
import { useStore } from 'zustand';
import { RatingType } from '../../core/constants/enums/rating-type';
import { appFont, APP_FONTS } from '../../core/themes/fonts';
import {
  applyFont,
  fontStatus,
  isFontLoaded,
  loadFontCode,
  type FontStatus,
} from '../../core/themes/font-status';
import { toHex } from '../../core/themes/tonal-palette';
import { t, type StringKey } from '../../core/i18n/en';
import type { ThemeMode } from '../../logic/bloc/theme-bloc/theme-bloc';
import { useAppStores, useRatingType } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useThemePrefs, useThemeStore } from '../theme-context';
import { Announcer } from './announcer';
import { ChoiceDialog, Tile } from './settings-parts';

const MODES: [ThemeMode, StringKey][] = [
  ['system', 'theme_mode_system'],
  ['light', 'theme_mode_light'],
  ['dark', 'theme_mode_dark'],
];
const DARK_STYLES: [boolean, StringKey][] = [
  [false, 'dark_mode_natural'],
  [true, 'dark_mode_amoled'],
];
const RATINGS: [RatingType, StringKey][] = [
  [RatingType.bar, 'rating_as_bar'],
  [RatingType.number, 'rating_as_number'],
];
const STATUS_TEXT: Partial<Record<FontStatus, StringKey>> = {
  loading: 'bookshelf_font_loading',
  'online-only': 'bookshelf_font_not_offline',
  failed: 'bookshelf_font_load_failed',
};

const choices = <T,>(entries: [T, StringKey][]) =>
  entries.map(([value, label]) => ({ value, label: t(label) }));
const labelOf = <T,>(entries: [T, StringKey][], current: T) => {
  const key = entries.find(([value]) => value === current)?.[1];
  return key && t(key);
};

type Open = 'mode' | 'dark' | 'font' | 'rating' | null;

export function SettingsApperanceScreen() {
  const theme = useThemeStore();
  const themeMode = useThemePrefs((s) => s.themeMode);
  const amoledDark = useThemePrefs((s) => s.amoledDark);
  const primaryColor = useThemePrefs((s) => s.primaryColor);
  const fontFamily = useThemePrefs((s) => s.fontFamily);
  const { ratingType } = useAppStores();
  const rating = useRatingType((s) => s.ratingType);
  const statuses = useStore(fontStatus);
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  const status = fontFamily === null ? undefined : statuses[fontFamily];
  const statusKey = status && STATUS_TEXT[status];
  const statusText = statusKey && t(statusKey);
  const fontLabel = appFont(fontFamily)?.label ?? t('font_default');

  return (
    <>
      <ScreenAppBar title={t('apperance')} back="always" backFallback={paths.settings} />
      <Box data-testid="route-settings-appearance" sx={{ maxWidth: 640, pb: 2 }}>
        <List>
          <Tile
            icon={<ColorLensIcon />}
            title={t('accent_color')}
            description={primaryColor === null ? t('bookshelf_default_color') : toHex(primaryColor)}
            to={paths.settingsAccent}
          />
          <Tile
            icon={<SunnyIcon />}
            title={t('theme_mode')}
            description={labelOf(MODES, themeMode)}
            onClick={() => setOpen('mode')}
          />
          <Tile
            icon={<ContrastIcon />}
            title={t('dark_mode_style')}
            description={labelOf(DARK_STYLES, amoledDark)}
            onClick={() => setOpen('dark')}
          />
          <Tile
            icon={<FontDownloadIcon />}
            title={t('font')}
            description={
              <>
                {fontLabel}
                {statusText ? (
                  <Box component="span" data-testid="font-status" sx={{ display: 'block' }}>
                    {statusText}
                  </Box>
                ) : null}
              </>
            }
            onClick={() => {
              void loadFontCode().catch(() => undefined);
              setOpen('font');
            }}
          />
          <Tile
            icon={<StarIcon />}
            title={t('rating_type')}
            description={labelOf(RATINGS, rating)}
            onClick={() => setOpen('rating')}
          />
        </List>
        <Announcer message={statusText ?? ''} />
      </Box>
      <ChoiceDialog
        open={open === 'mode'}
        onClose={close}
        title={t('select_theme_mode')}
        choices={choices(MODES)}
        current={themeMode}
        onChoose={(value) => theme.getState().change({ themeMode: value })}
      />
      <ChoiceDialog
        open={open === 'dark'}
        onClose={close}
        title={t('dark_mode_style')}
        choices={choices(DARK_STYLES)}
        current={amoledDark}
        onChoose={(value) => theme.getState().change({ amoledDark: value })}
      />
      <ChoiceDialog<string | null>
        open={open === 'font'}
        onClose={close}
        title={t('select_font')}
        choices={[
          { value: null, label: t('font_default') },
          ...APP_FONTS.map((font) => ({
            value: font.id,
            label: font.label,
            note: font.id === fontFamily ? statusText : undefined,
            fontFamily: isFontLoaded(statuses[font.id]) ? `"${font.css}"` : undefined,
          })),
        ]}
        current={fontFamily}
        onChoose={(value) => {
          // A new choice is loaded by the theme provider; the same one again is a retry.
          if (value !== null && value === fontFamily) void applyFont(value);
          theme.getState().change({ fontFamily: value });
        }}
      />
      <ChoiceDialog
        open={open === 'rating'}
        onClose={close}
        title={t('seletct_rating_type')}
        choices={choices(RATINGS)}
        current={rating}
        onChoose={(value) => ratingType.getState().change(value)}
      />
    </>
  );
}
