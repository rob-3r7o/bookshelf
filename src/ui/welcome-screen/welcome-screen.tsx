// Port of lib/ui/welcome_screen/welcome_screen.dart, lib/ui/welcome_screen/widgets/welcome_page_text.dart,
// lib/ui/welcome_screen/widgets/welcome_page_choices.dart, lib/ui/welcome_screen/widgets/welcome_choice_button.dart
// and lib/ui/welcome_screen/widgets/welcome_open_app_button.dart.
// Deviations: Dart's four swiped pages are one scrolling page (the choices second on a phone, beside
// the texts on a wide screen), so nothing is hidden behind a gesture and no focus has to follow a
// page change. Texts
// that name Openreads or its public code are Bookshelf's own, with a line about where the books
// are kept. A restore or an import is started on the backup page, as browsers open the file picker
// only from a click there. The v1 to v2 migration notice is not ported.
import AutoStoriesIcon from '@mui/icons-material/AutoStories';
import BarChartIcon from '@mui/icons-material/BarChart';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import RestoreIcon from '@mui/icons-material/Restore';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import { useId, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../core/i18n/en';
import { useAppStores } from '../app-shell/app-stores';
import { paths, type BackupArrival } from '../app-shell/routes';
import { SettingsOverflowMenu } from '../app-shell/settings-overflow-menu';
import { CSV_IMPORTS } from '../settings-screen/csv-import-titles';

/** One of Dart's text pages: its picture and its sentences. */
function Point({ icon, texts }: { icon: ReactNode; texts: readonly string[] }) {
  return (
    <Box sx={{ display: 'flex', gap: 2 }}>
      <Box sx={{ color: 'primary.main', display: 'flex', pt: 0.25 }}>{icon}</Box>
      <Box sx={{ minWidth: 0 }}>
        {texts.map((text) => (
          <Typography key={text} sx={{ '& + &': { mt: 1 } }}>
            {text}
          </Typography>
        ))}
      </Box>
    </Box>
  );
}

export function WelcomeScreen({ onStart }: { onStart: () => void }) {
  const { welcome } = useAppStores();
  const navigate = useNavigate();
  const choicesId = useId();

  const goToBackup = (focus: BackupArrival['focus']) => {
    welcome.getState().dismiss();
    void navigate(paths.settingsBackup, { state: { focus } satisfies BackupArrival });
  };

  const choice = (key: string, label: string, icon: ReactNode, focus: BackupArrival['focus']) => (
    <Button
      key={key}
      variant="outlined"
      size="large"
      startIcon={icon}
      onClick={() => goToBackup(focus)}
      sx={{ justifyContent: 'flex-start', textAlign: 'start' }}
    >
      {label}
    </Button>
  );

  return (
    <Box data-testid="route-welcome" sx={{ maxWidth: 1040, mx: 'auto', px: 2, pb: 4 }}>
      {/* Phones: Settings (e.g. the language) without having to choose first. */}
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', minHeight: { xs: 56, sm: 24 } }}>
        <Box sx={{ alignSelf: 'center' }}>
          <SettingsOverflowMenu />
        </Box>
      </Box>
      {/* One column on phones, with the choices right after the introduction, so that they show
          without scrolling; from 900 px they stand beside the texts. */}
      <Box
        sx={{
          display: 'grid',
          columnGap: 4,
          rowGap: 3,
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 3fr) minmax(0, 2fr)' },
          gridTemplateAreas: {
            xs: '"intro" "choices" "more"',
            md: '"intro choices" "more choices"',
          },
          gridTemplateRows: { md: 'auto 1fr' },
          alignItems: 'start',
          pt: { md: 6 },
        }}
      >
        <Box sx={{ gridArea: 'intro' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Box component="img" src="/icon.svg" alt="" sx={{ width: 64, height: 64 }} />
            <Typography
              component="h1"
              sx={{ fontSize: { xs: 28, md: 34 }, fontWeight: 'bold', minWidth: 0 }}
            >
              {t('bookshelf_welcome_title')}
            </Typography>
          </Box>
          <Typography sx={{ mt: 3 }}>{t('bookshelf_welcome_intro')}</Typography>
          <Typography sx={{ mt: 1 }}>{t('welcome_1_description_2')}</Typography>
        </Box>
        <Paper
          component="section"
          variant="outlined"
          aria-labelledby={choicesId}
          sx={{ gridArea: 'choices', p: 2 }}
        >
          <Typography
            id={choicesId}
            component="h2"
            sx={{ fontSize: '1.125rem', fontWeight: 'bold', mb: 2 }}
          >
            {t('help_to_get_started')}
          </Typography>
          <Stack spacing={1.5}>
            {choice('restore', t('restore_backup'), <RestoreIcon />, 'restore')}
            {CSV_IMPORTS.map(([format, title]) =>
              choice(format, t(title), <UploadFileIcon />, format),
            )}
            <Button
              variant="contained"
              size="large"
              startIcon={<AutoStoriesIcon />}
              onClick={onStart}
            >
              {t('start_adding_books')}
            </Button>
          </Stack>
        </Paper>
        <Stack spacing={3} sx={{ gridArea: 'more' }}>
          <Point
            icon={<BarChartIcon />}
            texts={[t('welcome_2_description_1'), t('welcome_2_description_2')]}
          />
          <Point
            icon={<LockOutlinedIcon />}
            texts={[t('bookshelf_welcome_storage'), t('welcome_3_description_3')]}
          />
        </Stack>
      </Box>
    </Box>
  );
}
