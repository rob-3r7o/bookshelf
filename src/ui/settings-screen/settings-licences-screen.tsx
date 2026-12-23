// The third-party licences page (Dart used Flutter's built-in showLicensePage). The list is
// written at build time (scripts/licences.ts) and fetched when the screen opens; the service
// worker precaches it, so it is there offline too.
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Typography,
} from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import type { LicenceData, LicencePackage } from '../../core/licences-data';
import { t } from '../../core/i18n/en';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { focusSx, waitingSx } from './waiting-sx';

async function fetchLicences(): Promise<LicenceData> {
  const response = await fetch(`${import.meta.env.BASE_URL}licences.json`);
  if (!response.ok) throw new Error(`Licences request answered ${response.status}`);
  const data = (await response.json()) as LicenceData;
  if (!Array.isArray(data.packages) || !Array.isArray(data.texts))
    throw new Error('Not a licence list');
  return data;
}

/** Licence files, shown as written but wrapped to the screen. */
function FileText({ text }: { text: string }) {
  return (
    <Typography
      variant="body2"
      // The licences are English.
      dir="ltr"
      lang="en"
      sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', mb: 2 }}
    >
      {text}
    </Typography>
  );
}

function PackageEntry({ entry, texts }: { entry: LicencePackage; texts: string[] }) {
  return (
    <Accordion
      disableGutters
      variant="outlined"
      // The texts are long: only an open entry holds them.
      slotProps={{ transition: { unmountOnExit: true }, heading: { component: 'h2' } }}
    >
      <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={focusSx}>
        <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          <Typography component="span" sx={{ display: 'block' }}>
            <bdi>{entry.name}</bdi>
          </Typography>
          <Typography
            component="span"
            variant="body2"
            color="text.secondary"
            sx={{ display: 'block' }}
          >
            <bdi>{`${entry.version} · ${entry.licence}`}</bdi>
          </Typography>
        </Box>
      </AccordionSummary>
      <AccordionDetails>
        {entry.texts.map((i) => (
          <FileText key={i} text={texts[i]!} />
        ))}
        {entry.notices.map((i) => (
          <Box key={i}>
            <Typography component="h3" sx={{ fontWeight: 'bold', mb: 1 }}>
              {t('bookshelf_licences_notice')}
            </Typography>
            <FileText text={texts[i]!} />
          </Box>
        ))}
      </AccordionDetails>
    </Accordion>
  );
}

export function SettingsLicencesScreen() {
  const [data, setData] = useState<LicenceData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    fetchLicences().then(
      (result) => {
        if (!live) return;
        setData(result);
        setFailed(false);
        setLoading(false);
      },
      (e: unknown) => {
        console.warn('Licences not loaded', e);
        if (!live) return;
        setFailed(true);
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  // The retry button goes away with the error: the focus moves to the first package.
  useEffect(() => {
    if (data && attempt > 0) list.current?.querySelector<HTMLElement>('button')?.focus();
  }, [data, attempt]);

  const retry = () => {
    if (loading) return;
    setLoading(true);
    setAttempt((n) => n + 1);
  };

  return (
    <>
      <ScreenAppBar
        title={t('bookshelf_third_party_licences')}
        back="always"
        backFallback={paths.settings}
      />
      <Box data-testid="route-settings-licences" sx={{ maxWidth: 640, p: 2 }}>
        {failed ? (
          <Box>
            <Typography role="alert" sx={{ mb: 2 }}>
              {t('bookshelf_licences_load_failed')}
            </Typography>
            <Button
              variant="contained"
              aria-disabled={loading || undefined}
              onClick={retry}
              sx={[waitingSx, focusSx, { '&.Mui-focusVisible': { outlineOffset: 2 } }]}
            >
              {t('try_again')}
            </Button>
          </Box>
        ) : data ? (
          <Box ref={list}>
            {data.packages.map((entry) => (
              <PackageEntry
                key={`${entry.name}@${entry.version}`}
                entry={entry}
                texts={data.texts}
              />
            ))}
          </Box>
        ) : (
          <Typography role="status">{t('bookshelf_loading')}</Typography>
        )}
      </Box>
    </>
  );
}
