// The charts of the chosen country could not be had. Everything else works without them.
// No Dart counterpart.
import { Box, Button } from '@mui/material';
import { td } from '../../core/i18n/discover';
import { InlineBanner } from '../common/inline-banner';
import { useLanguage } from '../language-context';
import { focusOrTitle } from './card-focus';
import { countryName } from './suggestion-text';
import { useDiscover } from './use-discover';

export function ChartsMissing({
  onOther,
  onRetry,
}: {
  /** Leads to the choice of another country; not needed where that is on the page. */
  onOther?: () => void;
  onRetry: () => void;
}) {
  const isMissing = useDiscover((s) => s.charts === 'failed' && s.catalogue === 'ready');
  const country = useDiscover((s) => s.country);
  const language = useLanguage((s) => s.active);
  if (!isMissing) return null;
  return (
    <Box role="status" sx={{ px: 'var(--edge)', pt: 3, maxWidth: 720 }}>
      <InlineBanner
        severity="info"
        // The message goes while it is tried: the focus waits at the title of the page.
        onRetry={() => {
          focusOrTitle(null);
          onRetry();
        }}
        data-testid="charts-failed"
        actions={
          onOther === undefined ? undefined : (
            <Button color="inherit" onClick={onOther} sx={{ minHeight: 40 }}>
              {td('bookshelf_discover_other_country')}
            </Button>
          )
        }
      >
        {td('bookshelf_discover_charts_failed', [countryName(country, language)])}
      </InlineBanner>
    </Box>
  );
}
