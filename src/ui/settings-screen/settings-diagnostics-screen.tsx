// The diagnostics page (plans/phase-5b.md): is the data safe, and a report to copy when something
// goes wrong. No Dart equivalent; it takes the place of Openreads' developer screen. Contract 8:
// counts and facts only, never library content or error messages.
import { Alert, Box, Button, TextField, Typography } from '@mui/material';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link } from 'react-router';
import { t, type StringKey } from '../../core/i18n/en';
import {
  askToKeepData,
  buildReport,
  checkDatabase,
  formatSize,
  readAppFacts,
  readLibraryCounts,
  readOfflineReady,
  readStorageFacts,
  type DatabaseCheck,
  type LibraryCounts,
  type NavigatorLike,
  type StorageFacts,
} from '../../logic/diagnostics';
import { ConnectivityService } from '../../resources/connectivity-service';
import { useAppLibrary } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { Announcer } from './announcer';
import { focusSx, waitingSx } from './waiting-sx';

const connectivity = new ConnectivityService();
const followConnection = (changed: () => void) => connectivity.subscribe(changed);
const isOnline = () => navigator.onLine;

const CHECK_TEXT: Record<DatabaseCheck, StringKey> = {
  ok: 'bookshelf_diagnostics_check_ok',
  problems: 'bookshelf_diagnostics_check_problems',
  failed: 'bookshelf_diagnostics_check_failed',
};

const buttonSx = [waitingSx, focusSx, { '&.Mui-focusVisible': { outlineOffset: 2 } }];

/** What a row says: still being read (`undefined`), unknown to the browser (`null`), or a value. */
function shown<T>(value: T | null | undefined, say: (v: T) => string): string {
  return value === undefined
    ? t('bookshelf_diagnostics_checking')
    : value === null
      ? t('bookshelf_diagnostics_unavailable')
      : say(value);
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <Box component="section" aria-labelledby={id} sx={{ mt: 3 }}>
      <Typography id={id} component="h2" sx={{ fontWeight: 'bold', color: 'primary.main', mb: 1 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

/** Label over value, so that a row is as high before its value arrives as after. */
function Facts({ rows }: { rows: [label: string, value: string][] }) {
  return (
    <Box component="dl" sx={{ m: 0 }}>
      {rows.map(([label, value]) => (
        <Box key={label} sx={{ mb: 1 }}>
          <Typography component="dt" variant="body2" color="text.secondary">
            {label}
          </Typography>
          <Typography component="dd" sx={{ m: 0, overflowWrap: 'anywhere' }}>
            <bdi>{value}</bdi>
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

export function SettingsDiagnosticsScreen() {
  const lib = useAppLibrary();
  const nav = navigator as NavigatorLike;
  // Only to draw again when the connection comes or goes; the fact itself is read below.
  useSyncExternalStore(followConnection, isOnline);
  const app = readAppFacts(
    lib.appVersion,
    nav,
    typeof window.matchMedia === 'function' ? (q) => window.matchMedia(q) : undefined,
  );

  const [offlineReady, setOfflineReady] = useState<boolean | null>();
  const [storage, setStorage] = useState<StorageFacts>();
  const [counts, setCounts] = useState<LibraryCounts>();
  const [check, setCheck] = useState<DatabaseCheck>();
  const [checking, setChecking] = useState(false);
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState(false);
  const [asked, setAsked] = useState(false);
  /** The last copy; `text` is what was to be copied, so that a selected report stays put. */
  const [copy, setCopy] = useState<{ done: boolean; text: string }>();
  const [announcement, setAnnouncement] = useState('');
  const reportField = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const nav = navigator as NavigatorLike;
    let live = true;
    void readOfflineReady(nav).then((ready) => {
      if (!live) return;
      setOfflineReady(ready);
      // On a first visit the service worker may still be storing the app.
      if (ready === false) void nav.serviceWorker?.ready?.then(() => live && setOfflineReady(true));
    });
    void readStorageFacts(nav).then((facts) => live && setStorage(facts));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    let latest = 0;
    const load = () => {
      const mine = ++latest;
      void readLibraryCounts(lib).then((result) => {
        if (live && mine === latest) setCounts(result);
      });
    };
    load();
    const unsubscribe = lib.events.subscribe(load);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [lib]);

  useEffect(() => {
    if (copy && !copy.done) {
      reportField.current?.focus();
      reportField.current?.select();
    }
  }, [copy]);

  const report = buildReport({ app, offlineReady, storage, counts, check });

  const ask = async () => {
    if (asking || storage?.persisted !== false) return;
    setAsking(true);
    setRefused(false);
    setAnnouncement('');
    const answer = await askToKeepData(navigator);
    const granted = answer === 'granted';
    setAsked(true);
    setRefused(!granted);
    setStorage((facts) => facts && { ...facts, persisted: granted });
    setAnnouncement(t(granted ? 'bookshelf_storage_granted' : 'bookshelf_diagnostics_ask_refused'));
    setAsking(false);
  };

  const runCheck = async () => {
    if (checking) return;
    setChecking(true);
    setCheck(undefined);
    setAnnouncement(t('bookshelf_diagnostics_check_running'));
    const result = await checkDatabase(lib.db);
    setCheck(result);
    setAnnouncement(t(CHECK_TEXT[result]));
    setChecking(false);
  };

  const copyReport = async () => {
    const text = report;
    setCopy(undefined);
    setAnnouncement('');
    try {
      // Asked for while the click is handled: Safari refuses a later write.
      await navigator.clipboard.writeText(text);
      setCopy({ done: true, text });
      setAnnouncement(t('bookshelf_diagnostics_copied'));
    } catch {
      setCopy({ done: false, text });
      setAnnouncement(t('bookshelf_diagnostics_copy_failed'));
    }
  };

  const persisted = storage?.persisted;
  const askShown = !storage || (storage.canAsk && (persisted === false || asked));

  return (
    <>
      <ScreenAppBar
        title={t('bookshelf_diagnostics_title')}
        back="always"
        backFallback={paths.settings}
      />
      <Box data-testid="route-settings-diagnostics" sx={{ maxWidth: 640, p: 2 }}>
        <Announcer message={announcement} />
        <Typography>{t('bookshelf_diagnostics_intro')}</Typography>

        <Group title={t('bookshelf_diagnostics_app_heading')}>
          <Facts
            rows={[
              [t('version'), app.version],
              [t('bookshelf_diagnostics_browser'), shown(app.browser, String)],
              [
                t('bookshelf_diagnostics_opened_as'),
                shown(app.openedAs, (o) =>
                  t(o === 'app' ? 'bookshelf_diagnostics_installed' : 'bookshelf_diagnostics_tab'),
                ),
              ],
              [
                t('bookshelf_diagnostics_connection'),
                shown(app.online, (o) =>
                  t(o ? 'bookshelf_diagnostics_online' : 'bookshelf_diagnostics_offline'),
                ),
              ],
              [
                t('bookshelf_diagnostics_offline_use'),
                shown(offlineReady, (r) =>
                  t(
                    r
                      ? 'bookshelf_diagnostics_offline_ready'
                      : 'bookshelf_diagnostics_offline_not_ready',
                  ),
                ),
              ],
            ]}
          />
        </Group>

        <Group title={t('bookshelf_storage_title')}>
          <Facts
            rows={[
              [
                t('bookshelf_diagnostics_storage_used'),
                shown(storage ? storage.used : undefined, formatSize),
              ],
              [
                t('bookshelf_diagnostics_storage_available'),
                shown(storage ? storage.available : undefined, formatSize),
              ],
            ]}
          />
          {/* Laid out from the start, with the longest usual answer, so that nothing moves. */}
          <Typography sx={{ visibility: storage ? 'visible' : 'hidden', mb: 1 }}>
            {t(
              persisted === true
                ? 'bookshelf_storage_granted'
                : persisted === null
                  ? 'bookshelf_storage_unsupported'
                  : 'bookshelf_storage_denied',
            )}
          </Typography>
          <Button
            variant="outlined"
            aria-disabled={asking || persisted !== false || undefined}
            onClick={() => void ask()}
            sx={[...buttonSx, { visibility: storage && askShown ? 'visible' : 'hidden' }]}
          >
            {t('bookshelf_diagnostics_ask')}
          </Button>
          {refused && (
            <Typography sx={{ mt: 1 }}>{t('bookshelf_diagnostics_ask_refused')}</Typography>
          )}
        </Group>

        <Group title={t('bookshelf_diagnostics_library_heading')}>
          <Facts
            rows={(
              [
                ['bookshelf_diagnostics_books', 'books'],
                ['deleted_books', 'deletedBooks'],
                ['bookshelf_diagnostics_covers_expected', 'coversExpected'],
                ['bookshelf_diagnostics_covers_missing', 'coversMissing'],
                ['bookshelf_diagnostics_goals', 'goals'],
              ] as const
            ).map(([label, key]) => [t(label), shown(counts ? counts[key] : undefined, String)])}
          />
        </Group>

        <Group title={t('bookshelf_diagnostics_check_heading')}>
          <Typography sx={{ mb: 1 }}>{t('bookshelf_diagnostics_check_about')}</Typography>
          <Button
            variant="contained"
            aria-disabled={checking || undefined}
            onClick={() => void runCheck()}
            sx={buttonSx}
          >
            {t('bookshelf_diagnostics_check')}
          </Button>
          {checking && (
            <Typography sx={{ mt: 1 }}>{t('bookshelf_diagnostics_check_running')}</Typography>
          )}
          {check && (
            // Not an alert of its own: the announcer reads it.
            <Alert role="note" severity={check === 'ok' ? 'success' : 'warning'} sx={{ mt: 1 }}>
              {t(CHECK_TEXT[check])}
              {check === 'problems' && (
                <Box>
                  <Button
                    component={Link}
                    to={paths.settingsBackup}
                    color="inherit"
                    variant="outlined"
                    sx={[...buttonSx, { mt: 1 }]}
                  >
                    {t('backup_and_restore')}
                  </Button>
                </Box>
              )}
            </Alert>
          )}
        </Group>

        <Group title={t('bookshelf_diagnostics_report_heading')}>
          <Button variant="contained" onClick={() => void copyReport()} sx={buttonSx}>
            {t('bookshelf_diagnostics_copy')}
          </Button>
          {copy && (
            <Typography sx={{ mt: 1 }}>
              {t(copy.done ? 'bookshelf_diagnostics_copied' : 'bookshelf_diagnostics_copy_failed')}
            </Typography>
          )}
          {copy && !copy.done && (
            <TextField
              label={t('bookshelf_diagnostics_report_label')}
              value={copy.text}
              inputRef={reportField}
              multiline
              fullWidth
              sx={{ mt: 2 }}
              // The report is English, and reads left to right, in every language.
              slotProps={{ htmlInput: { readOnly: true, lang: 'en', dir: 'ltr' } }}
            />
          )}
        </Group>
      </Box>
    </>
  );
}
