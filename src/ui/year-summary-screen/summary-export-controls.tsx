import { Button, Stack, Typography } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { t } from '../../core/i18n/en';
import {
  canShareSummary,
  exportSummary,
  summaryFilename,
  type SummaryRenderInput,
} from './export-summary';

export function SummaryExportControls({
  input,
  preparing,
}: {
  input: SummaryRenderInput;
  preparing: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const job = useMemo(() => ({ input, attempt, preparing }), [input, attempt, preparing]);
  const [result, setResult] = useState<{ job: typeof job; blob: Blob | null }>();
  const [shareState, setShareState] = useState<{ job: typeof job; failed: boolean }>();
  const ready = result?.job === job ? result.blob : null;
  const error = result?.job === job && !result.blob;
  const sharing = shareState?.job === job && !shareState.failed;
  const canPrepare = (ready !== null || error) && !sharing;
  useEffect(() => {
    if (job.preparing) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const finish = (blob: Blob | null) => {
        if (!controller.signal.aborted) setResult({ job, blob });
      };
      void exportSummary(job.input, controller.signal).then(finish, () => finish(null));
    }, 100);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [job]);
  const download = () => {
    if (!ready) return;
    const url = URL.createObjectURL(ready);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = summaryFilename(input.year);
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const share = async () => {
    if (!ready || !canShareSummary(ready, input.year)) return;
    setShareState({ job, failed: false });
    try {
      await navigator.share({
        files: [new File([ready], summaryFilename(input.year), { type: 'image/png' })],
      });
      setShareState(undefined);
    } catch (reason) {
      const cancelled =
        (reason instanceof DOMException || reason instanceof Error) && reason.name === 'AbortError';
      setShareState(cancelled ? undefined : { job, failed: true });
    }
  };
  const shareable = ready ? canShareSummary(ready, input.year) : false;
  return (
    <Stack spacing={1} sx={{ my: 2, minWidth: 0, alignItems: 'flex-start' }}>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button
          onClick={() => {
            if (canPrepare) setAttempt((value) => value + 1);
          }}
          aria-disabled={!canPrepare}
        >
          {t('bookshelf_summary_prepare_image')}
        </Button>
        <Button onClick={download} disabled={!ready}>
          {t('bookshelf_summary_download_png')}
        </Button>
        {shareable && (
          <Button onClick={() => void share()} disabled={sharing}>
            {t('share')}
          </Button>
        )}
      </Stack>
      {preparing || (!ready && !error) ? (
        <Typography role="status">{t('bookshelf_summary_preparing')}</Typography>
      ) : null}
      {ready && <Typography role="status">{t('bookshelf_summary_image_ready')}</Typography>}
      {shareState?.job === job && shareState.failed && (
        <Typography role="alert">{t('bookshelf_summary_share_failed')}</Typography>
      )}
      {error && <Typography role="alert">{t('bookshelf_summary_export_failed')}</Typography>}
    </Stack>
  );
}
