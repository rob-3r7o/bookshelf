// Port of lib/ui/settings_screen/settings_accent_screen.dart: the standard colours of its picker
// (Flutter's `Colors.primaries` and grey) and a colour of the user's own.
// Deviations: a choice applies at once and the screen stays, so there is no Save button; the
// browser's colour input stands in for the colour wheel; "Default color" goes back to Bookshelf's
// own colours (plans/phase-5a.md, decision 2); no Material You.
import CheckIcon from '@mui/icons-material/Check';
import { Box, Button, ButtonBase, TextField, Typography } from '@mui/material';
import { useId, useState, type FormEvent } from 'react';
import { contrastRatio, toHex } from '../../core/themes/tonal-palette';
import { t, type StringKey } from '../../core/i18n/en';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { SEED_COLOR } from '../theme';
import { useThemePrefs, useThemeStore } from '../theme-context';

const STANDARD_COLORS: readonly (readonly [number, StringKey])[] = [
  [0xf44336, 'bookshelf_color_red'],
  [0xe91e63, 'bookshelf_color_pink'],
  [0x9c27b0, 'bookshelf_color_purple'],
  [0x673ab7, 'bookshelf_color_deep_purple'],
  [0x3f51b5, 'bookshelf_color_indigo'],
  [0x2196f3, 'bookshelf_color_blue'],
  [0x03a9f4, 'bookshelf_color_light_blue'],
  [0x00bcd4, 'bookshelf_color_cyan'],
  [0x009688, 'bookshelf_color_teal'],
  [0x4caf50, 'bookshelf_color_green'],
  [0x8bc34a, 'bookshelf_color_light_green'],
  [0xcddc39, 'bookshelf_color_lime'],
  [0xffeb3b, 'bookshelf_color_yellow'],
  [0xffc107, 'bookshelf_color_amber'],
  [0xff9800, 'bookshelf_color_orange'],
  [0xff5722, 'bookshelf_color_deep_orange'],
  [0x795548, 'bookshelf_color_brown'],
  [0x607d8b, 'bookshelf_color_blue_grey'],
  [0x9e9e9e, 'bookshelf_color_grey'],
];

/** `#RRGGBB`, with or without the `#`. */
const parseHex = (text: string) => {
  const hex = /^\s*#?([0-9a-f]{6})\s*$/i.exec(text)?.[1];
  return hex === undefined ? null : parseInt(hex, 16);
};

const focusSx = {
  '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
} as const;

export function SettingsAccentScreen() {
  const theme = useThemeStore();
  const color = useThemePrefs((s) => s.primaryColor);
  /** The field's text while it is being edited; otherwise it follows the colour. */
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const standardId = useId();
  const customId = useId();
  const shown = color === null ? SEED_COLOR : toHex(color);

  const apply = (primaryColor: number | null) => theme.getState().change({ primaryColor });
  const choose = (primaryColor: number | null) => {
    setDraft(null);
    setInvalid(false);
    apply(primaryColor);
  };
  const finish = (event?: FormEvent) => {
    event?.preventDefault();
    if (draft === null) return;
    if (parseHex(draft) === null) setInvalid(true);
    else setDraft(null);
  };

  return (
    <>
      <ScreenAppBar
        title={t('select_accent_color')}
        back="always"
        backFallback={paths.settingsAppearance}
      />
      <Box data-testid="route-settings-accent" sx={{ maxWidth: 640, p: 2 }}>
        <Button
          variant={color === null ? 'contained' : 'outlined'}
          aria-pressed={color === null}
          startIcon={color === null ? <CheckIcon /> : undefined}
          onClick={() => choose(null)}
          sx={focusSx}
        >
          {t('bookshelf_default_color')}
        </Button>
        <Typography id={standardId} component="h2" sx={{ mt: 3, mb: 1.5, fontWeight: 'bold' }}>
          {t('standard_color')}
        </Typography>
        <Box
          role="group"
          aria-labelledby={standardId}
          sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}
        >
          {STANDARD_COLORS.map(([value, name]) => (
            <ButtonBase
              key={value}
              focusRipple
              aria-label={t(name)}
              title={t(name)}
              aria-pressed={color === value}
              onClick={() => choose(value)}
              sx={{
                ...focusSx,
                width: 48,
                height: 48,
                borderRadius: '50%',
                bgcolor: toHex(value),
                forcedColorAdjust: 'none',
                color: contrastRatio(value, 0) > contrastRatio(value, 0xffffff) ? '#000' : '#FFF',
                border: 1,
                borderColor: 'divider',
              }}
            >
              {color === value ? <CheckIcon /> : null}
            </ButtonBase>
          ))}
        </Box>
        <Typography id={customId} component="h2" sx={{ mt: 3, mb: 1.5, fontWeight: 'bold' }}>
          {t('custom_color')}
        </Typography>
        <Box
          component="form"
          aria-labelledby={customId}
          onSubmit={finish}
          sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}
        >
          <Box
            component="input"
            type="color"
            aria-label={t('select_color')}
            value={shown.toLowerCase()}
            onChange={(e) => choose(parseHex(e.target.value))}
            sx={{
              flex: 'none',
              width: 56,
              height: 56,
              p: 0.5,
              border: 1,
              borderColor: 'divider',
              borderRadius: 1,
              bgcolor: 'transparent',
              cursor: 'pointer',
              '&:focus-visible': {
                outline: '2px solid',
                outlineColor: 'primary.main',
                outlineOffset: 2,
              },
            }}
          />
          <TextField
            label={t('bookshelf_hex_color')}
            value={draft ?? shown}
            onChange={(e) => {
              const text = e.target.value;
              setDraft(text);
              setInvalid(false);
              const value = parseHex(text);
              if (value !== null) apply(value);
            }}
            onBlur={() => finish()}
            error={invalid}
            helperText={invalid ? t('bookshelf_invalid_hex_color') : undefined}
            autoComplete="off"
            spellCheck={false}
            slotProps={{ htmlInput: { maxLength: 7, autoCapitalize: 'characters', dir: 'ltr' } }}
            sx={{ flex: 1, minWidth: 0, maxWidth: 320 }}
          />
        </Box>
      </Box>
    </>
  );
}
